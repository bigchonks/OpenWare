//! AI agents in a browser, where none can reach the page.

use crate::model::session::{Command, Session};
use eframe::egui::Context;

pub const COMMANDS: [Command; 0] = [];

/// The link to agents, which no agent uses.
#[derive(Default)]
pub struct Live(());

impl Live {
    pub fn pump(&mut self, _: &Context, _: &mut Session, _: fn() -> Session) {}
}
