//! Sending audio to another app from a browser page, which reaches no installed app: the menus have
//! nothing to add.

use crate::model::project::Project;
use crate::model::session::{Command, Request};
use eframe::egui::Ui;

pub const COMMANDS: [Command; 0] = [];

pub fn send_to_menu(_: &mut Ui, _: &Project, _: &mut Vec<Request>) {}

/// Whether the menus have items that send.
pub const SENDS: bool = false;

pub fn selection_items(_: &mut Ui, _: &Project) -> Option<Request> {
    None
}

pub fn track_item(_: &mut Ui, _: &Project, _: usize) -> Option<Request> {
    None
}
