//! The Transport toolbar's icon buttons, and the Time toolbar's Audio position.

use crate::model::project::Project;
use crate::model::session::Request;
use crate::shared::keys::key;
use crate::shared::time::format_time;
use crate::shared::tool_buttons::{ToolButton, tool_buttons};
use eframe::egui::{Key, Ui};
use openware_native::text::t;
use openware_native::{icons, ui};

/// The Transport toolbar's buttons.
const BUTTONS: [ToolButton; 5] = [
    (icons::PLAY, "Play", key(Key::Space), "transport.play"),
    (icons::PAUSE, "Pause", key(Key::P), "transport.pause"),
    (icons::SQUARE, "Stop", None, "transport.stop"),
    (
        icons::SKIP_BACK,
        "Skip to Start",
        key(Key::Home),
        "cursor.project-start",
    ),
    (
        icons::SKIP_FORWARD,
        "Skip to End",
        key(Key::End),
        "cursor.project-end",
    ),
];

/// The Transport toolbar's icon buttons, each with its name and shortcut as its tooltip; the
/// command of the one pressed.
pub fn transport_toolbar(ui: &mut Ui) -> Option<Request> {
    tool_buttons(ui, &BUTTONS)
}

/// The Time toolbar's Audio position: the play head's time while playing or paused, else the
/// cursor's, as hh:mm:ss.mmm.
pub fn audio_position(ui: &mut Ui, project: &Project) {
    let time = format_time(project.transport.position(project.selection.start));
    ui::status(ui, &t("Audio position"), &time);
}
