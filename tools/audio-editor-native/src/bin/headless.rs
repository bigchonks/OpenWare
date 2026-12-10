//! The headless session the validation tests drive: one JSON request per line on standard input
//! and one JSON response per line on standard output, in order (NativeRequest and NativeResponse in
//! packages/tool-sdk/src/headless/index.ts). It exits when its input closes. Started with a mode,
//! such as `commands` or `mcp`, it is the editor's command line or MCP server instead.

use audio_editor_native::app::new_session;
use audio_editor_native::features::agents;
use audio_editor_native::model::session::Session;
use audio_editor_native::model::updates::TOOL;
use std::io::{self, BufRead, Write};
use std::process::ExitCode;

fn main() -> io::Result<ExitCode> {
    openware_native::text::install(TOOL, openware_native::catalogs!());
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let Some(code) = agents::run(&args, start) {
        return Ok(ExitCode::from(code));
    }
    let mut session = start();
    let mut output = io::stdout().lock();
    for line in io::stdin().lock().lines() {
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        writeln!(output, "{}", agents::respond(&mut session, &line, start))?;
        output.flush()?;
    }
    Ok(ExitCode::SUCCESS)
}

/// A session as on first use, without devices or a command log.
fn start() -> Session {
    new_session(None)
}
