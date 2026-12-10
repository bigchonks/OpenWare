//! The Edit toolbar's Undo and Redo buttons.

use crate::model::history::History;
use crate::model::session::Request;
use crate::shared::keys::ctrl;
use crate::shared::tool_buttons::{ToolButton, tool_buttons};
use eframe::egui::{Key, Ui};
use openware_native::icons;

const UNDO: ToolButton = (icons::UNDO_2, "Undo", ctrl(Key::Z), "history.undo");
const REDO: ToolButton = (icons::REDO_2, "Redo", ctrl(Key::Y), "history.redo");

/// The Undo and Redo buttons, each with its name and shortcut as its tooltip, and disabled while
/// there is nothing to undo or redo; the command of the one pressed.
pub fn edit_buttons(ui: &mut Ui, history: &History) -> Option<Request> {
    let buttons = [
        (UNDO, history.undoes().is_some()),
        (REDO, history.redoes().is_some()),
    ];
    let mut pressed = None;
    for (button, enabled) in buttons {
        let add = |ui: &mut Ui| tool_buttons(ui, &[button]);
        pressed = ui.add_enabled_ui(enabled, add).inner.or(pressed);
    }
    pressed
}
