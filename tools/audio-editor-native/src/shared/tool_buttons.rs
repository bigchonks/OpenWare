//! A toolbar's row of icon buttons, each running a command.

use crate::model::session::Request;
use crate::shared::json::Json;
use crate::shared::text::translate;
use eframe::egui::{KeyboardShortcut, Ui};
use openware_native::ui;

/// A toolbar's icon button: its icon, its name, the shortcut its tooltip shows and its command.
pub type ToolButton = (char, &'static str, Option<KeyboardShortcut>, &'static str);

/// The icon buttons of `buttons` in a row, each with its name, in the language the editor is
/// shown in, and its shortcut as its tooltip; the command of the one pressed.
pub fn tool_buttons(ui: &mut Ui, buttons: &[ToolButton]) -> Option<Request> {
    let mut pressed = None;
    for (icon, name, keys, command) in buttons {
        if ui::icon_button(ui, *icon, &translate(name), keys.as_ref()).clicked() {
            pressed = Some((*command, Json::Null));
        }
    }
    pressed
}
