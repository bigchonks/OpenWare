//! The Extra menu (audio.extra-menu) of keyboard commands.

use super::menus::{Item, KEYS_ONLY, Opens, commands, item, key, shift};
use super::{edit_menu::LABEL_MOVES, toolbars::TOOL_KEYS, tracks_menu::TRACK_KEYS};
use super::{transport_menu::CURSOR_KEYS, transport_menu::PLAYING};
use crate::features::{devices::rescan_item, export::export_as, tracks::start_volume};
use crate::model::{project::Project, session::Request};
use crate::shared::json::Json::{self, Bool, Number};
use crate::shared::text::translate;
use eframe::egui::{Key, KeyboardShortcut, Modifiers, Ui, ViewportCommand};
use openware_native::text::t;
use openware_native::ui;

const EDIT: [Item; 2] = [
    item("Delete Key", "edit.delete", key(Key::Backspace)),
    item("Delete Key2", "edit.delete", key(Key::Delete)),
];

const PLAY_AT_SPEED: [Item; 2] = [
    item("Normal Play-at-Speed", "transport.play-at-speed", None),
    item("Play-at-Speed Once", "transport.play-at-speed-once", None),
];

const FOCUS: [Item; 5] = [
    item(
        "Move Focus to Previous Track",
        "focus.previous",
        key(Key::ArrowUp),
    ),
    item(
        "Move Focus to Next Track",
        "focus.next",
        key(Key::ArrowDown),
    ),
    item(
        "Move Focus to Previous and Select",
        "focus.previous-select",
        shift(Key::ArrowUp),
    ),
    item(
        "Move Focus to Next and Select",
        "focus.next-select",
        shift(Key::ArrowDown),
    ),
    item("Toggle Focused Track", "focus.toggle", key(Key::Enter)),
];

/// Item, Export Audio's Format, whether only the selection.
const EXPORTS: [(&str, &str, bool); 5] = [
    ("Export as MP3", "MP3 Files", false),
    ("Export as WAV", "WAV (Microsoft)", false),
    ("Export as OGG", "Ogg Vorbis Files", false),
    ("Export as FLAC", "FLAC Files", false),
    ("Export Selected Audio", "WAV (Microsoft)", true),
];

const F11: KeyboardShortcut = KeyboardShortcut::new(Modifiers::NONE, Key::F11);

/// Play-at-Speed's Increase and Decrease items.
const SPEED_STEPS: [&str; 2] = ["Increase Playback Speed", "Decrease Playback Speed"];

/// The Mixer submenu's items for each meter: the meter's argument, Adjust, then Increase and
/// Decrease its volume.
const VOLUMES: [(&str, &str, [&str; 2]); 2] = [
    (
        "playback",
        "Adjust Playback Volume",
        ["Increase Playback Volume", "Decrease Playback Volume"],
    ),
    (
        "recording",
        "Adjust Recording Volume",
        ["Increase Recording Volume", "Decrease Recording Volume"],
    ),
];

/// Extra > Seek: each item's name and keys, its command and whether it seeks by Long seek period.
const SEEKS: [(&str, KeyboardShortcut, &str, bool); 4] = [
    (
        "Short Seek Left During Playback",
        KeyboardShortcut::new(Modifiers::NONE, Key::ArrowLeft),
        "transport.seek-back",
        false,
    ),
    (
        "Short Seek Right During Playback",
        KeyboardShortcut::new(Modifiers::NONE, Key::ArrowRight),
        "transport.seek-forward",
        false,
    ),
    (
        "Long Seek Left During Playback",
        KeyboardShortcut::new(Modifiers::SHIFT, Key::ArrowLeft),
        "transport.seek-back",
        true,
    ),
    (
        "Long Seek Right During Playback",
        KeyboardShortcut::new(Modifiers::SHIFT, Key::ArrowRight),
        "transport.seek-forward",
        true,
    ),
];

/// Extra > Selection's Snap-To items: each one's name and the mode it chooses.
const SNAP_MODES: [(&str, &str); 3] = [
    ("Snap-To Off", "off"),
    ("Snap-To Nearest", "nearest"),
    ("Snap-To Prior", "prior"),
];

/// The Extra menu, if View > Extra Menus is on; what its item opens.
pub(super) fn extra_menu(
    ui: &mut Ui,
    project: &Project,
    requests: &mut Vec<Request>,
) -> Option<Opens> {
    let mut opens = None;
    if project.preferences.checked("showExtraMenus") {
        ui::menu(ui, &t("Extra"), |ui| {
            opens = extra_items(ui, project, requests)
        });
    }
    opens
}

/// F11 toggles Full Screen, even without the Extra menu.
pub(super) fn full_screen_key(ui: &Ui) {
    if ui.input_mut(|input| input.consume_shortcut(&F11)) {
        switch_full_screen(ui);
    }
}

fn switch_full_screen(ui: &Ui) {
    let full = ui.input(|input| input.viewport().fullscreen) == Some(true);
    ui.ctx()
        .send_viewport_cmd(ViewportCommand::Fullscreen(!full));
}

fn extra_items(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) -> Option<Opens> {
    let transport = &project.transport;
    ui::submenu(ui, &t("Transport"), |ui| {
        commands(ui, &PLAYING, requests);
        commands(ui, &KEYS_ONLY[2..], requests);
        for (name, held, command) in [
            ("Scrub Forwards", Key::I, "transport.scrub-forwards"),
            ("Scrub Backwards", Key::U, "transport.scrub-backwards"),
        ] {
            let args = Json::object([("held", Bool(true))]);
            requests.extend(run_item(ui, (name, key(held)), (command, args)));
        }
    });
    ui::submenu(ui, &t("Tools"), |ui| commands(ui, &TOOL_KEYS, requests));
    ui::submenu(ui, &t("Mixer"), |ui| mixer(ui, project, requests));
    ui::submenu(ui, &t("Edit"), |ui| commands(ui, &EDIT, requests));
    ui::submenu(ui, &t("Device"), |ui| {
        requests.extend(rescan_item(ui, transport.playing()))
    });
    ui::submenu(ui, &t("Play-at-Speed"), |ui| {
        commands(ui, &PLAY_AT_SPEED, requests);
        let speed = (SPEED_STEPS, transport.speed, (0.01, 3.0));
        steps(ui, speed, ("transport.playback-speed", "speed"), requests);
    });
    ui::submenu(ui, &t("Seek"), |ui| seek(ui, requests));
    ui::submenu(ui, &t("Selection"), |ui| selection(ui, project, requests));
    ui::submenu(ui, &t("Focus"), |ui| commands(ui, &FOCUS, requests));
    ui::submenu(ui, &t("Cursor"), |ui| commands(ui, &CURSOR_KEYS, requests));
    ui::submenu(ui, &t("Track"), |ui| commands(ui, &TRACK_KEYS, requests));
    let mut opens = None;
    ui::submenu(ui, &t("Export"), |ui| {
        for (name, format, selection) in EXPORTS {
            if ui::menu_item(ui, &translate(name), None).clicked() {
                export_as(ui, (format, selection));
                opens = Some(Opens::ExportAudio);
            }
        }
    });
    let full = ui.input(|input| input.viewport().fullscreen) == Some(true);
    if ui::check_item(ui, &t("Enable Full Screen"), full, Some(&F11)).clicked() {
        switch_full_screen(ui);
    }
    opens
}

/// An item showing `keys`; `request` once chosen.
fn run_item(
    ui: &mut Ui,
    (name, keys): (&str, Option<KeyboardShortcut>),
    request: Request,
) -> Option<Request> {
    ui::menu_item(ui, &translate(name), keys.as_ref())
        .clicked()
        .then_some(request)
}

/// The Increase and Decrease items `names`: `command` with `arg` = `now` ± 0.1, clamped.
fn steps(
    ui: &mut Ui,
    (names, now, (low, high)): ([&str; 2], f64, (f64, f64)),
    (command, arg): (&'static str, &str),
    requests: &mut Vec<Request>,
) {
    for (name, step) in names.into_iter().zip([0.1, -0.1]) {
        let args = Json::object([(arg, Number((now + step).clamp(low, high)))]);
        requests.extend(run_item(ui, (name, None), (command, args)));
    }
}

fn mixer(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    for (at, (meter, adjust, names)) in VOLUMES.into_iter().enumerate() {
        let volume = project.transport.meters.volumes[at];
        if ui::menu_item(ui, &translate(adjust), None).clicked() {
            start_volume(ui, at, volume);
        }
        let volume = (names, f64::from(volume), (0.0, 1.0));
        steps(ui, volume, ("meter.volume", meter), requests);
    }
}

fn seek(ui: &mut Ui, requests: &mut Vec<Request>) {
    for (name, keys, command, long) in SEEKS {
        let args = Json::object([("long", Bool(long))]);
        requests.extend(run_item(ui, (name, Some(keys)), (command, args)));
    }
}

/// Selection to Start/End, label moves and Snap-To modes.
fn selection(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    commands(ui, &KEYS_ONLY[..2], requests);
    commands(ui, &LABEL_MOVES, requests);
    ui.separator();
    for (name, mode) in SNAP_MODES {
        if ui::radio_item(ui, &translate(name), project.grid.snap == mode).clicked() {
            requests.push(("select.snap-mode", Json::object([("mode", mode.into())])));
        }
    }
}
