//! The Tracks menu and submenus, and the mute and solo keys.

use super::menus::{Item, commands, item, shift};
use crate::features::tracks::start_resample;
use crate::model::{project::Project, session::Request};
use crate::shared::json::Json;
use crate::shared::text::translate;
use eframe::egui::{Key, KeyboardShortcut, Modifiers, Ui};
use openware_native::text::t;
use openware_native::ui;

/// Tracks > Add New.
const ADD_NEW: [Item; 3] = [
    item("Mono Track", "tracks.add-mono", None),
    item("Stereo Track", "tracks.add-stereo", None),
    item("Label Track", "tracks.add-label", None),
];

/// The Tracks menu's items after Add New.
const TRACKS: [Item; 1] = [item("Remove Tracks", "tracks.remove", None)];

/// Tracks > Mix, for the selected tracks.
const MIX: [Item; 3] = [
    item("Mix Stereo Down to Mono", "tracks.mix-stereo-to-mono", None),
    item("Mix and Render", "tracks.mix-and-render", None),
    item(
        "Mix and Render to New Track",
        "tracks.mix-and-render-new",
        None,
    ),
];

/// Tracks > Mute/Unmute: all the tracks, or the selected ones.
pub(super) const MUTE_UNMUTE: [Item; 4] = [
    item(
        "Mute All Tracks",
        "tracks.mute-all",
        ctrl_with(Modifiers::NONE),
    ),
    item(
        "Unmute All Tracks",
        "tracks.unmute-all",
        ctrl_with(Modifiers::SHIFT),
    ),
    item("Mute Tracks", "tracks.mute", ctrl_with(Modifiers::ALT)),
    item(
        "Unmute Tracks",
        "tracks.unmute",
        ctrl_with(Modifiers::ALT.plus(Modifiers::SHIFT)),
    ),
];

/// Tracks > Pan, for the selected tracks.
const PAN: [Item; 3] = [
    item("Left", "tracks.pan-left", None),
    item("Right", "tracks.pan-right", None),
    item("Center", "tracks.pan-center", None),
];

/// Tracks > Align Tracks.
const ALIGN: [Item; 7] = [
    item("Align End to End", "tracks.align-end-to-end", None),
    item("Align Together", "tracks.align-together", None),
    item("Start to Zero", "tracks.align-start-to-zero", None),
    item(
        "Start to Cursor/Selection Start",
        "tracks.align-start-to-cursor",
        None,
    ),
    item(
        "Start to Selection End",
        "tracks.align-start-to-selection-end",
        None,
    ),
    item(
        "End to Cursor/Selection Start",
        "tracks.align-end-to-cursor",
        None,
    ),
    item(
        "End to Selection End",
        "tracks.align-end-to-selection-end",
        None,
    ),
];

/// Tracks > Sort Tracks.
const SORT: [Item; 2] = [
    item("By Start Time", "tracks.sort-by-start", None),
    item("By Name", "tracks.sort-by-name", None),
];

/// Align Tracks' toggle.
const MOVE_SELECTION: Item = item(
    "Move Selection with Tracks",
    "tracks.move-selection-with-tracks",
    None,
);

/// Tracks > Sync-Lock toggle.
const SYNC_LOCK: Item = item(
    "Keep tracks synchronized (Sync-Lock)",
    "tracks.sync-lock",
    None,
);

/// The keys that mute and solo the focused track and open its Track menu, whose items are in the
/// Extra menu.
pub(super) const TRACK_KEYS: [Item; 3] = [
    item("Mute/Unmute", "track.mute", shift(Key::U)),
    item("Solo/Unsolo", "track.solo", shift(Key::S)),
    item("Open Menu", "track.menu", shift(Key::M)),
];

/// Ctrl, with `modifiers` held as well, and U.
const fn ctrl_with(modifiers: Modifiers) -> Option<KeyboardShortcut> {
    Some(KeyboardShortcut::new(
        Modifiers::COMMAND.plus(modifiers),
        Key::U,
    ))
}

/// The Tracks menu, adding the command of the item chosen to `requests`; Resample opens its
/// dialog. Resample and Mix are disabled while no track of `project` is selected.
pub(super) fn tracks_menu(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    ui::submenu(ui, &t("Add New"), |ui| {
        commands(ui, &ADD_NEW, requests);
        let time = [item("Time Track", "tracks.add-time", None)];
        let free = project.tracks.iter().all(|track| track.speed.is_none());
        ui.add_enabled_ui(free, |ui| commands(ui, &time, requests));
    });
    commands(ui, &TRACKS, requests);
    let selected = project.tracks.iter().any(|track| track.selected);
    ui.add_enabled_ui(selected, |ui| {
        if ui::menu_item(ui, &t("Resample"), None).clicked() {
            start_resample(ui, project.rate);
        }
        ui::submenu(ui, &t("Mix"), |ui| commands(ui, &MIX, requests));
    });
    ui::submenu(ui, &t("Mute/Unmute"), |ui| {
        commands(ui, &MUTE_UNMUTE, requests)
    });
    ui::submenu(ui, &t("Pan"), |ui| commands(ui, &PAN, requests));
    ui.separator();
    ui::submenu(ui, &t("Align Tracks"), |ui| {
        commands(ui, &ALIGN, requests);
        ui.separator();
        let on = project.move_selection_with_tracks;
        if ui::check_item(ui, &translate(MOVE_SELECTION.name), on, None).clicked() {
            requests.push((MOVE_SELECTION.command, Json::Null));
        }
    });
    ui::submenu(ui, &t("Sort Tracks"), |ui| commands(ui, &SORT, requests));
    ui.separator();
    if ui::check_item(ui, &translate(SYNC_LOCK.name), project.sync_lock, None).clicked() {
        requests.push((SYNC_LOCK.command, Json::Null));
    }
}
