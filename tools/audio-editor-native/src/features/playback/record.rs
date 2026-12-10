//! Recording from the chosen recording device onto a track, and the Transport toolbar's Record
//! button (audio.record).

use crate::model::devices::Devices;
use crate::model::project::Project;
use crate::model::session::{Command, Request};
use crate::shared::json::Json;
use eframe::egui::{Key, KeyboardShortcut, Modifiers, Ui};
use openware_native::text::t;
use openware_native::{icons, ui};

/// The shortcut of Record, which the Record button's tooltip shows.
const RECORD_KEYS: KeyboardShortcut = KeyboardShortcut::new(Modifiers::NONE, Key::R);

/// The commands that start recording.
pub const RECORD_COMMANDS: [Command; 2] = [
    Command::devices("transport.record", record),
    Command::devices("transport.record-new-track", record_new_track),
];

/// Records into the selected audio track that has as many channels as Recording Channels, from the
/// selection's start; without one, or while Record on a new track is on, records onto a new track
/// as record_new_track does.
fn record(devices: &mut Devices, project: &mut Project, _: &Json) -> Result<Json, String> {
    project.can_record(devices)?;
    let track = project.recording_track(devices.channels);
    start(devices, project, track)
}

/// Records onto a new track of Recording Channels' channels, named as the Recording page of
/// Preferences says, from the cursor.
fn record_new_track(
    devices: &mut Devices,
    project: &mut Project,
    _: &Json,
) -> Result<Json, String> {
    project.can_record(devices)?;
    let track = project.add_recording_track(devices.channels);
    start(devices, project, track)
}

/// Starts recording from the selection's start onto the track at `track`. Test Input feeds the
/// recording while it has audio, and the recording device otherwise.
fn start(devices: &Devices, project: &mut Project, track: usize) -> Result<Json, String> {
    project.record(track, project.selection.start, devices.input.clone());
    Ok(Json::Null)
}

/// The Transport toolbar's Record button, a circle: a click records, and Shift and a click
/// records onto a new track; the command it runs when pressed.
pub fn record_button(ui: &mut Ui) -> Option<Request> {
    if !ui::icon_button(ui, icons::CIRCLE, &t("Record"), Some(&RECORD_KEYS)).clicked() {
        return None;
    }
    let command = match ui.input(|input| input.modifiers.shift) {
        true => "transport.record-new-track",
        false => "transport.record",
    };
    Some((command, Json::Null))
}
