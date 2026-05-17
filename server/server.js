#!/usr/bin/env node
"use strict";

// Code Lens Line Counter — LSP server.
// Responds to `textDocument/codeLens` with a single lens at line 0 showing
// the file's line count and its +/- diff vs. the git worktree HEAD.

const { execFile } = require("child_process");
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

// ----------------------------------------------------------------------------
// JSON-RPC over stdio
// ----------------------------------------------------------------------------

let stdinBuf = Buffer.alloc(0);

process.stdin.on("data", (chunk) => {
  stdinBuf = Buffer.concat([stdinBuf, chunk]);
  drain();
});
process.stdin.on("end", () => process.exit(0));

function drain() {
  while (true) {
    const headerEnd = stdinBuf.indexOf("\r\n\r\n");
    if (headerEnd === -1) return;

    const header = stdinBuf.slice(0, headerEnd).toString("utf8");
    const m = header.match(/Content-Length:\s*(\d+)/i);
    if (!m) {
      stdinBuf = stdinBuf.slice(headerEnd + 4);
      continue;
    }
    const len = parseInt(m[1], 10);
    const bodyStart = headerEnd + 4;
    if (stdinBuf.length < bodyStart + len) return;

    const body = stdinBuf.slice(bodyStart, bodyStart + len).toString("utf8");
    stdinBuf = stdinBuf.slice(bodyStart + len);

    let msg;
    try {
      msg = JSON.parse(body);
    } catch {
      continue;
    }
    handle(msg);
  }
}

function write(obj) {
  const body = JSON.stringify(obj);
  process.stdout.write(
    `Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n${body}`,
  );
}

const reply = (id, result) => write({ jsonrpc: "2.0", id, result });
const replyErr = (id, code, message) =>
  write({ jsonrpc: "2.0", id, error: { code, message } });

// ----------------------------------------------------------------------------
// Method dispatch
// ----------------------------------------------------------------------------

function handle(msg) {
  const { id, method, params } = msg;

  switch (method) {
    case "initialize":
      return reply(id, {
        capabilities: {
          textDocumentSync: { openClose: true, change: 1, save: true },
          codeLensProvider: { resolveProvider: false },
        },
        serverInfo: { name: "code-lens-line-counter", version: "0.0.1" },
      });

    case "initialized":
    case "textDocument/didOpen":
    case "textDocument/didChange":
    case "textDocument/didSave":
    case "textDocument/didClose":
      return;

    case "textDocument/codeLens":
      return codeLens(id, params);

    case "shutdown":
      return reply(id, null);

    case "exit":
      return process.exit(0);

    default:
      if (id !== undefined && id !== null) {
        replyErr(id, -32601, `Method not found: ${method}`);
      }
  }
}

// ----------------------------------------------------------------------------
// Code Lens — line count + git worktree diff
// ----------------------------------------------------------------------------

function codeLens(id, params) {
  const uri = params.textDocument.uri;

  let filePath;
  try {
    filePath = fileURLToPath(uri);
  } catch {
    return reply(id, []);
  }

  let lineCount;
  try {
    lineCount = countLines(fs.readFileSync(filePath, "utf8"));
  } catch {
    return reply(id, []);
  }

  gitNumstat(filePath, ({ added, removed }) => {
    const title = `📊 ${lineCount} lines (+${added} / -${removed} in worktree)`;
    reply(id, [makeLens(title)]);
  });
}

function makeLens(title) {
  return {
    range: {
      start: { line: 0, character: 0 },
      end: { line: 0, character: 0 },
    },
    command: { title, command: "code-lens-line-counter.noop" },
  };
}

function gitNumstat(filePath, cb) {
  execFile(
    "git",
    ["diff", "--numstat", "--", filePath],
    { cwd: path.dirname(filePath), timeout: 1500, windowsHide: true },
    (err, stdout) => {
      if (err) return cb({ added: 0, removed: 0 });
      const row = stdout.split("\n").find((l) => l.trim().length > 0);
      if (!row) return cb({ added: 0, removed: 0 });
      const [a, r] = row.split(/\s+/);
      cb({ added: parseInt(a, 10) || 0, removed: parseInt(r, 10) || 0 });
    },
  );
}

function countLines(text) {
  if (text.length === 0) return 0;
  let n = 1;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) n++;
  }
  if (text.charCodeAt(text.length - 1) === 10) n--;
  return n;
}

process.on("uncaughtException", () => process.exit(1));
