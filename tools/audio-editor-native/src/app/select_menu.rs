//! The Select menu and its Tracks, Region, Spectral and Audio Clips submenus.

use super::menus::{Item, commands, ctrl, ctrl_shift, item, key, shift};
use crate::model::session::Request;
use crate::shared::keys::alt;
use eframe::egui::{Key, Ui};
use openware_native::text::t;
use openware_native::ui;

/// The Select menu's first items.
pub(super) const SELECT: [Item; 2] = [
    item("All", "select.all", ctrl(Key::A)),
    item("None", "select.none", None),
];

/// Select > Tracks.
pub(super) const SELECT_TRACKS: [Item; 2] = [
    item("In All Tracks", "select.all-tracks", ctrl_shift(Key::K)),
    item(
        "In All Sync-Locked Tracks",
        "select.sync-locked",
        ctrl_shift(Key::Y),
    ),
];

/// Select > Region.
pub(super) const REGION: [Item; 7] = [
    item(
        "Left at Playback Position",
        "select.left-at-playback",
        key(Key::OpenBracket),
    ),
    item(
        "Right at Playback Position",
        "select.right-at-playback",
        key(Key::CloseBracket),
    ),
    item(
        "Track Start to Cursor",
        "select.track-start-to-cursor",
        shift(Key::J),
    ),
    item(
        "Cursor to Track End",
        "select.cursor-to-track-end",
        shift(Key::K),
    ),
    item("Track Start to End", "select.track-start-to-end", None),
    item("Store Selection", "select.store", None),
    item("Retrieve Selection", "select.retrieve", None),
];

/// Select > Spectral.
pub(super) const SPECTRAL: [Item; 3] = [
    item(
        "Toggle Spectral Selection",
        "select.spectral-toggle",
        key(Key::Q),
    ),
    item(
        "Next Higher Peak Frequency",
        "select.next-higher-peak",
        None,
    ),
    item("Next Lower Peak Frequency", "select.next-lower-peak", None),
];

/// Select > Audio Clips.
pub(super) const SELECT_CLIPS: [Item; 4] = [
    item(
        "Previous Clip Boundary to Cursor",
        "select.previous-boundary-to-cursor",
        None,
    ),
    item(
        "Cursor to Next Clip Boundary",
        "select.cursor-to-next-boundary",
        None,
    ),
    item("Previous Clip", "select.previous-clip", alt(Key::Comma)),
    item("Next Clip", "select.next-clip", alt(Key::Period)),
];

/// The Select menu's last items: the stored cursor position, then At Zero Crossings.
pub(super) const CURSOR_AND_ZERO: [Item; 3] = [
    item("Cursor to Stored Cursor Position", "cursor.to-stored", None),
    item("Store Cursor Position", "select.store-cursor", None),
    item("At Zero Crossings", "select.zero-crossings", key(Key::Z)),
];

/// The Select menu; adds the chosen command to `requests`.
pub(super) fn select_menu(ui: &mut Ui, requests: &mut Vec<Request>) {
    commands(ui, &SELECT, requests);
    ui::submenu(ui, &t("Tracks"), |ui| {
        commands(ui, &SELECT_TRACKS, requests)
    });
    ui::submenu(ui, &t("Region"), |ui| commands(ui, &REGION, requests));
    ui::submenu(ui, &t("Spectral"), |ui| commands(ui, &SPECTRAL, requests));
    ui::submenu(ui, &t("Audio Clips"), |ui| {
        commands(ui, &SELECT_CLIPS, requests)
    });
    ui.separator();
    let (cursor, zero) = CURSOR_AND_ZERO.split_at(2);
    commands(ui, cursor, requests);
    ui.separator();
    commands(ui, zero, requests);
}
