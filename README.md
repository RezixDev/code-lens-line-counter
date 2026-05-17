# Worktree Line Counter — Zed Extension

A local Zed extension that shows the **line count of the current file** plus the **+added / -removed** lines from `git diff` against the worktree's HEAD, rendered as a Code Lens pinned at the top of the file:

```
📊 File: 312 lines (+18 / -4 in worktree)
```

## Architecture

Zed loads extensions as sandboxed **WASM** modules — they cannot read files, spawn processes, or talk to git directly. The heavy lifting therefore lives in a small **native LSP server** that the WASM module asks Zed to spawn:

```
┌────────────────────────┐     spawn      ┌─────────────────────────────┐
│  src/lib.rs  (WASM)    │ ─────────────► │  server/server.js  (Node)   │
│  zed::Extension impl   │                │  LSP over stdio             │
│  language_server_cmd() │ ◄───────────── │  textDocument/codeLens      │
└────────────────────────┘   code lens    └─────────────────────────────┘
                                                       │
                                                       ▼
                                              git diff --numstat
```

| File | Purpose |
|------|---------|
| `extension.toml` | Zed manifest. Declares the language server, the languages it attaches to, and grants the `process.exec` capability needed to spawn `node`. |
| `Cargo.toml` | Rust crate compiled to `wasm32-wasip2`. `crate-type = ["cdylib"]`. |
| `src/lib.rs` | Implements `zed::Extension::language_server_command` and returns `{ command: "node", args: ["server/server.js"] }`. |
| `server/server.js` | Zero-dependency Node.js LSP. Handles `initialize`, `textDocument/{didOpen,didChange,didSave,didClose}`, and `textDocument/codeLens`. Shells out to `git diff --numstat`. |
| `server/package.json` | Metadata only — no `npm install` required. |

## Prerequisites

- **Rust** with the WASM target:
  ```sh
  rustup target add wasm32-wasip2
  ```
- **Node.js ≥ 18** on your `PATH` (the extension calls `worktree.which("node")`).
- **Zed** (any version that ships `schema_version = 1` extensions, i.e. 0.131+).
- **git** on your `PATH` for the diff stats. Without it, the lens will say `[no git]`.

## Build

From the repository root:

```sh
cargo build --release --target wasm32-wasip2
```

This produces `target/wasm32-wasip2/release/worktree_line_counter.wasm`. Zed picks this up automatically when you install the directory as a dev extension — you do **not** need to copy it anywhere.

No build step is needed for the LSP server: it's plain JavaScript and ships as-is.

## Install in Zed (Dev Extension)

1. Open Zed.
2. Open the command palette: `cmd-shift-p` (macOS) / `ctrl-shift-p` (Linux).
3. Run **`zed: install dev extension`**.
4. In the file picker, select this project's root directory (the one containing `extension.toml`).
5. Zed compiles the WASM (if needed), registers the language server, and reloads.

To uninstall, run **`zed: extensions`** → find *Worktree Line Counter* → **Uninstall**.

## Try it

Open any file whose language is listed in `extension.toml` (Rust, Markdown, JS/TS, Python, Go, …). Within a second or two you should see the lens at the top of the buffer. Edit the file and save — the `+x / -y` counters update on the next code-lens refresh.

> **Note on Zed + Code Lens.** Zed renders LSP code lenses inline above the target line. If you don't see anything, check that:
> - The file's language matches one in `extension.toml > [language_servers.worktree-line-counter].languages`.
> - `node` is on Zed's `PATH` (launching Zed from a terminal that has `node` is the easiest way to guarantee this on macOS).
> - The extension is enabled (`zed: extensions`).

## Debugging

The LSP writes diagnostics to **stderr**, which Zed routes to its language-server log:

- Command palette → **`zed: open language server logs`** → pick *Worktree Line Counter*.

Common failure modes:

| Symptom | Likely cause |
|---------|--------------|
| Lens never appears | Language not listed in `extension.toml`; or `node` not on PATH. |
| Lens shows `[no git]` | File is not inside a git repository, or `git` binary is missing. |
| Lens shows `+0 / -0` after edits | Changes haven't been written to disk yet — git only sees saved content. |

## Extending

- **Add languages**: append to the `languages = [...]` list in `extension.toml`.
- **Add staged diff**: in `server/server.js`, also run `git diff --cached --numstat -- <file>` and surface both numbers.
- **Make the lens clickable**: set `command.command` to a real LSP command name and handle `workspace/executeCommand` in the server (e.g. to open a diff view).

## Layout

```
worktree-line-counter/
├── Cargo.toml
├── extension.toml
├── README.md
├── src/
│   └── lib.rs              # WASM extension (Rust)
└── server/
    ├── package.json
    └── server.js           # Native LSP (Node.js)
```
