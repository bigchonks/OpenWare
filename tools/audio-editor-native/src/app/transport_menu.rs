//! The Transport menu, and the keys that move the cursor in the track area.

use super::menus::{Item, commands, item, key, shift};
use crate::features::zoom::transport_options_menu;
use crate::features::{devices::rescan_item, playback, record_options};
use crate::model::{project::Project, session::Request};
use crate::shared::json::Json;
use crate::shared::keys::{shift_alt, shown};
use crate::shared::text::translate;
use eframe::egui::{Key, Ui};
use openware_native::text::t;
use openware_native::ui;

/// Transport > Playing.
pub(super) const PLAYING: [Item; 4] = [
    item("Play/Stop", "transport.play", key(Key::Space)),
    item(
        "Play/Stop and Set Cursor",
        "transport.play-set-cursor",
        key(Key::X),
    ),
    item("Play Once/Stop", "transport.play-once", shift(Key::Space)),
    item("Pause", "transport.pause", key(Key::P)),
];

/// Transport > Recording, which lists Pause too.
pub(super) const RECORDING: [Item; 3] = [
    item("Record", "transport.record", key(Key::R)),
    item(
        "Record New Track",
        "transport.record-new-track",
        shift(Key::R),
    ),
    item(
        "Punch and Roll Record",
        "transport.punch-and-roll",
        shift(Key::D),
    ),
];

/// Transport > Looping, whose first item, Enable Looping, is checked while looping is on.
pub(super) const LOOPING: [Item; 5] = [
    item("Enable Looping", "transport.looping", key(Key::L)),
    item("Clear Loop", "transport.clear-loop", shift_alt(Key::L)),
    item(
        "Set Loop to Selection",
        "transport.loop-to-selection",
        shift(Key::L),
    ),
    item("Set Loop In", "transport.loop-in", None),
    item("Set Loop Out", "transport.loop-out", None),
];

/// Transport > Cursor to.
pub(super) const CURSOR_TO: [Item; 8] = [
    item("Selection Start", "cursor.selection-start", None),
    item("Selection End", "cursor.selection-end", None),
    item("Track Start", "cursor.track-start", key(Key::J)),
    item("Track End", "cursor.track-end", key(Key::K)),
    item(
        "Previous Clip Boundary",
        "cursor.previous-clip-boundary",
        None,
    ),
    item("Next Clip Boundary", "cursor.next-clip-boundary", None),
    item("Project Start", "cursor.project-start", key(Key::Home)),
    item("Project End", "cursor.project-end", key(Key::End)),
];

/// The keys of the track area that move the cursor: Left and Right by one pixel's time, comma
/// and period by Short seek period, and Shift with them by Long seek period.
pub(super) const CURSOR_KEYS: [Item; 6] = [
    item("Cursor Left", "cursor.left", key(Key::ArrowLeft)),
    item("Cursor Right", "cursor.right", key(Key::ArrowRight)),
    item("Short Seek Left", "cursor.seek-back", key(Key::Comma)),
    item("Short Seek Right", "cursor.seek-forward", key(Key::Period)),
    item("Long Seek Left", "cursor.long-seek-back", shift(Key::Comma)),
    item(
        "Long Seek Right",
        "cursor.long-seek-forward",
        shift(Key::Period),
    ),
];

/// The Transport menu; adds the chosen command to `requests`;
/// Rescan Audio Devices is disabled while playing.
pub(super) fn transport_menu(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    let transport = &project.transport;
    ui::submenu(ui, &t("Playing"), |ui| commands(ui, &PLAYING, requests));
    ui::submenu(ui, &t("Recording"), |ui| {
        commands(ui, &RECORDING, requests);
        playback::timer_item(ui, project);
        commands(ui, &PLAYING[3..], requests);
    });
    ui::submenu(ui, &t("Cursor to"), |ui| commands(ui, &CURSOR_TO, requests));
    ui::submenu(ui, &t("Looping"), |ui| {
        let [enable, rest @ ..] = &LOOPING;
        let keys = shown(ui, enable.command, enable.keys);
        if ui::check_item(
            ui,
            &translate(enable.name),
            transport.looping,
            keys.as_ref(),
        )
        .clicked()
        {
            requests.push((enable.command, Json::Null));
        }
        commands(ui, rest, requests);
    });
    ui::submenu(ui, &t("Scrubbing"), |ui| {
        playback::scrubbing_menu(ui, project, requests)
    });
    ui::submenu(ui, &t("Transport Options"), |ui| {
        record_options::recording_options_items(ui, project, requests);
        transport_options_menu(ui, project, requests);
    });
    ui.separator();
    requests.extend(rescan_item(ui, transport.playing()));
}

/// Whether a focused widget that is dragged, such as a slider, keeps Left and Right for itself
/// rather than leaving them to move the cursor.
pub(super) fn arrows_kept(ui: &Ui) -> bool {
    let focused = ui.memory(|memory| memory.focused());
    let response = focused.and_then(|id| ui.ctx().read_response(id));
    response.is_some_and(|response| response.sense.senses_drag())
}
