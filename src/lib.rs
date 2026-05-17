use zed_extension_api::{self as zed, LanguageServerId, Result, Worktree};

struct CodeLensLineCounter;

impl zed::Extension for CodeLensLineCounter {
    fn new() -> Self {
        Self
    }

    fn language_server_command(
        &mut self,
        _language_server_id: &LanguageServerId,
        worktree: &Worktree,
    ) -> Result<zed::Command> {
        let node = worktree
            .which("node")
            .ok_or_else(|| "`node` was not found on PATH. Install Node.js >= 18.".to_string())?;

        Ok(zed::Command {
            command: node,
            args: vec!["server/server.js".to_string()],
            env: Default::default(),
        })
    }
}

zed::register_extension!(CodeLensLineCounter);
