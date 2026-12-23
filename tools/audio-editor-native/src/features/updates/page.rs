//! Software Update in a browser, where there is none: a page is always the newest version, so
//! nothing here runs, shows or restarts anything.

use crate::model::session::{Command, Request, Session};
use crate::model::updates::Updates;
use eframe::egui::Ui;

pub const COMMANDS: [Command; 0] = [];

/// The dialog, which never opens.
#[derive(Default)]
pub struct SoftwareUpdate {
    pub open: bool,
}

impl SoftwareUpdate {
    pub fn open(&mut self) {}

    pub fn finish(&mut self, _: &Ui, _: &mut Session) {}

    pub fn show(&mut self, _: &Ui, _: &Updates, _: Option<&str>) -> Option<Request> {
        None
    }
}

pub fn restart(_: &Updates) {}
