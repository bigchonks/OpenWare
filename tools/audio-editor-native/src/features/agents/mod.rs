//! Using the editor from a script or an AI agent (audio.agents). The program and the headless
//! binary hand their arguments to openware_native::agent first thing: it gives them their command
//! line and MCP server, and asks the session through the headless line protocol, which
//! [`respond`] answers as the headless binary does. While the person lets agents in, the open
//! window answers them instead, through [`Live`], which the window pumps every frame.

mod protocol;
#[cfg(test)]
mod tests;

pub use protocol::respond;

use crate::model::agents::{AGENT_NAME, allow_agents};
use crate::model::project::Project;
use crate::model::session::{Command, Session};
use crate::shared::json::Json;
use eframe::egui::Context;
use openware_native::agent;

pub const COMMANDS: [Command; 1] = [Command::new("agents.allow", allow)];

/// What the spec says about each command, written by the owner from it.
const CATALOG: &str = include_str!("../../../../../product/agents/audio-editor-native.json");

/// Serves the mode `args` ask for, such as `commands` or `mcp`, on a session `start` makes, and
/// returns the exit code. `None` when they name no mode: the program then opens its window.
pub fn run(args: &[String], start: fn() -> Session) -> Option<u8> {
    if !agent::wanted(args) {
        return None;
    }
    let mut session = start();
    let mut answer = |request: &str| respond(&mut session, request, start).to_string();
    agent::run(AGENT_NAME, CATALOG, args, &mut answer)
}

/// The open window's link to agents, which follows the person's switch.
pub struct Live(agent::Live);

impl Default for Live {
    fn default() -> Live {
        Live(agent::Live::new(AGENT_NAME))
    }
}

impl Live {
    /// Answers what agents have asked of `session` since the last frame. `start` makes the session
    /// app.restart opens.
    pub fn pump(&mut self, context: &Context, session: &mut Session, start: fn() -> Session) {
        let mut answer = |request: &str| respond(session, request, start).to_string();
        self.0.pump(context, &mut answer);
    }
}

/// Lets AI agents use the open window, or stops them, as Preferences > Let AI agents use this
/// window does; `on` says which.
fn allow(_: &mut Project, args: &Json) -> Result<Json, String> {
    let Some(Json::Bool(on)) = args.get("on") else {
        return Err("Say whether agents may use the window with on: true or false.".into());
    };
    allow_agents(*on)?;
    Ok(Json::Null)
}
