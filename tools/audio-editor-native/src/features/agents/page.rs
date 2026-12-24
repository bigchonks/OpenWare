//! Openware's assistant in a browser page, which works in the window the person sees. The page
//! asks through the headless line protocol, which [`respond`] answers as the headless binary does.

mod protocol;

use crate::model::agents::AGENT_NAME;
use crate::model::session::{Command, Session};
use eframe::egui::Context;
use openware_native::agent;
use protocol::respond;

pub const COMMANDS: [Command; 0] = [];

/// The page's link to the assistant.
pub struct Live(agent::Live);

impl Default for Live {
    fn default() -> Live {
        Live(agent::Live::new(AGENT_NAME))
    }
}

impl Live {
    /// Answers what the assistant has asked of `session` since the last frame. `start` makes the
    /// session app.restart opens.
    pub fn pump(&mut self, context: &Context, session: &mut Session, start: fn() -> Session) {
        let mut answer = |request: &str| respond(session, request, start).to_string();
        self.0.pump(context, &mut answer);
    }
}
