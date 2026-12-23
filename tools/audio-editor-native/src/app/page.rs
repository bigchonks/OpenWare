//! How the editor starts in a browser page, which has no command line and no other window.

use super::{new_session, show};
use crate::features::devices;
use crate::model::session::Session;
use eframe::egui::Context;
use std::path::PathBuf;

/// Shows the editor in the page and returns at once.
pub fn launch() -> Result<(), String> {
    show(session, Window)
}

/// The page, which no later start reaches.
pub(super) struct Window;

impl Window {
    pub(super) fn asked(&self, _: &Context) -> Option<Vec<PathBuf>> {
        None
    }
}

/// The session the page uses, which plays on the browser's audio device.
pub(super) fn session() -> Session {
    let mut session = new_session(None);
    session.devices = devices::system();
    session
}
