//! The menu bar and its menus, with each item's shortcut.

use super::edit_menu::{
    AUDIO_CLIPS, EDIT, LABEL_MOVES, LABELED_AUDIO, LABELS, REMOVE_SPECIAL, edit_menu,
};
use super::effect_menu::{ANALYZERS, REPEAT, choose};
use super::effect_menu::{analyze_menu, effect_menu, generate_menu, tools_menu};
use super::extra_menu::{extra_menu, full_screen_key};
use super::file_menu::{file_menu, file_opens};
use super::help_menu::help_menu;
use super::select_menu::{
    CURSOR_AND_ZERO, REGION, SELECT, SELECT_CLIPS, SELECT_TRACKS, SPECTRAL, select_menu,
};
use super::tracks_menu::{MUTE_UNMUTE, TRACK_KEYS, tracks_menu};
use super::transport_menu::{CURSOR_TO, LOOPING, PLAYING, RECORDING, arrows_kept, transport_menu};
use crate::features::{help::Dialog, preferences::preferences_key, project::Action};
use crate::features::{note_tracks::MidiFile, tracks::LabelFile, waveform, zoom};
use crate::model::effect::Effect;
use crate::model::session::{Request, Session};
use crate::model::{project::Project, shortcuts::Shortcuts};
use crate::shared::json::Json;
pub(super) use crate::shared::keys::{ctrl, ctrl_shift, key, shift};
use crate::shared::keys::{read, shown};
use crate::shared::text::translate;
use eframe::egui::{Key, KeyboardShortcut, Panel, Ui};
use openware_native::text::t;
use openware_native::ui;
use std::cmp::Reverse;

/// What a menu item or its shortcut asks the editor to open.
#[derive(Clone, Copy)]
pub enum Opens {
    /// The system's file dialog of File > Import > Audio.
    ImportAudio,
    /// The system's file dialog of File > Import > Labels or File > Export Other > Export Labels.
    LabelFile(LabelFile),
    /// The system's file dialog of File > Import > MIDI or File > Export Other > Export MIDI.
    MidiFile(MidiFile),
    /// The Export Audio dialog.
    ExportAudio,
    /// The History dialog.
    History,
    /// The Mixer.
    Mixer,
    /// The Software Update dialog, which Help > Check for Updates opens as it checks.
    SoftwareUpdate,
    /// A dialog of the Help menu, such as About.
    Help(Dialog),
    /// What a File menu item of the project does, such as Save Project.
    Project(Action),
    /// The dialog of an effect, such as Amplify.
    Effect(&'static Effect),
    /// A settings-free analyzer or effect's message, such as Measure RMS: name and command.
    Analysis(&'static str, &'static str),
    /// A side Analyze window by name: Contrast or Plot Spectrum.
    Beside(&'static str),
    /// The Macro Manager.
    MacroManager,
    /// Tools > Apply Macro > Palette.
    MacroPalette,
}

/// A menu item that runs a command, with its default shortcut if it has one.
pub(super) struct Item {
    pub(super) name: &'static str,
    pub(super) command: &'static str,
    pub(super) keys: Option<KeyboardShortcut>,
}

pub(super) const fn item(
    name: &'static str,
    command: &'static str,
    keys: Option<KeyboardShortcut>,
) -> Item {
    Item {
        name,
        command,
        keys,
    }
}

/// View > Zoom.
const ZOOM: [Item; 5] = [
    item("Zoom In", "view.zoom-in", ctrl(Key::Num1)),
    item("Zoom Normal", "view.zoom-normal", ctrl(Key::Num2)),
    item("Zoom Out", "view.zoom-out", ctrl(Key::Num3)),
    item("Zoom to Selection", "view.zoom-selection", ctrl(Key::E)),
    item("Zoom Toggle", "view.zoom-toggle", shift(Key::Z)),
];

/// View > Track Size.
const TRACK_SIZE: [Item; 4] = [
    item("Fit to Width", "view.fit-width", ctrl(Key::F)),
    item("Fit to Height", "view.fit-height", ctrl_shift(Key::F)),
    item(
        "Collapse All Tracks",
        "view.collapse-all",
        ctrl_shift(Key::C),
    ),
    item(
        "Expand Collapsed Tracks",
        "view.expand-all",
        ctrl_shift(Key::X),
    ),
];

/// View > Skip to.
const SKIP_TO: [Item; 2] = [
    item("Selection Start", "view.skip-to-selection-start", None),
    item("Selection End", "view.skip-to-selection-end", None),
];

/// Edit menu commands' shortcuts beyond the one their item shows.
const MORE_KEYS: [Item; 3] = [
    item("Redo", "history.redo", ctrl_shift(Key::Z)),
    item("Delete", "edit.delete", key(Key::Delete)),
    item("Delete", "edit.delete", key(Key::Backspace)),
];

/// Commands with a shortcut but no item in the menus shown by default.
pub(super) const KEYS_ONLY: [Item; 3] = [
    item(
        "Selection to Start",
        "select.to-project-start",
        shift(Key::Home),
    ),
    item("Selection to End", "select.to-project-end", shift(Key::End)),
    item(
        "Play Cut Preview",
        "transport.play-cut-preview",
        key(Key::C),
    ),
];

/// The menu bar of `session`'s project, with the Generate and Effect menus of its effects and
/// the Tools menu of its macros, adding the command of the item chosen to `requests`; then what
/// the item chosen opens.
pub fn menu_bar(ui: &mut Ui, session: &Session, requests: &mut Vec<Request>) -> Option<Opens> {
    let (project, effects) = (&session.project, &session.effects()[..]);
    let mut opens = None;
    Panel::top("menu bar").show(ui, |ui| {
        ui::menu_bar(ui, |ui| {
            ui::menu(ui, &t("File"), |ui| {
                opens = file_menu(ui, project, requests)
            });
            ui::menu(ui, &t("Edit"), |ui| edit_menu(ui, project, requests));
            ui::menu(ui, &t("Select"), |ui| select_menu(ui, requests));
            ui::menu(ui, &t("View"), |ui| {
                opens = view_menu(ui, project, requests).or(opens);
            });
            ui::menu(ui, &t("Transport"), |ui| {
                transport_menu(ui, project, requests)
            });
            ui::menu(ui, &t("Tracks"), |ui| tracks_menu(ui, project, requests));
            ui::menu(ui, &t("Generate"), |ui| {
                opens = generate_menu(ui, effects).or(opens)
            });
            ui::menu(ui, &t("Effect"), |ui| {
                opens = effect_menu(ui, effects, project, requests).or(opens);
            });
            ui::menu(ui, &t("Analyze"), |ui| {
                opens = analyze_menu(ui, effects, project, requests).or(opens);
            });
            ui::menu(ui, &t("Tools"), |ui| {
                opens = tools_menu(ui, session, requests).or(opens);
            });
            opens = extra_menu(ui, project, requests).or(opens);
            ui::menu(ui, &t("Help"), |ui| {
                opens = help_menu(ui, requests).or(opens)
            });
        });
    });
    requests.extend(crate::features::workspace::import_dialogs(ui));
    opens
}

/// The View menu of `project`, adding the command of the item chosen to `requests`; then the
/// window History or Mixer opens, if one was chosen.
fn view_menu(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) -> Option<Opens> {
    ui::submenu(ui, &t("Zoom"), |ui| commands(ui, &ZOOM, requests));
    ui::submenu(ui, &t("Track Size"), |ui| {
        commands(ui, &TRACK_SIZE, requests)
    });
    ui::submenu(ui, &t("Skip to"), |ui| commands(ui, &SKIP_TO, requests));
    zoom::toolbars_menu(ui, project, requests);
    ui::submenu(ui, &t("Timeline"), |ui| {
        zoom::timeline_menu(ui, project, requests)
    });
    waveform::view_items(ui, &project.view, requests);
    let mut opens = None;
    for (name, window) in [("History", Opens::History), ("Mixer", Opens::Mixer)] {
        if ui::menu_item(ui, &translate(name), None).clicked() {
            opens = Some(window);
        }
    }
    opens
}

/// The menus' items with shortcuts, each group with its place in the menus. Keyboard Shortcuts
/// lists each group under the first menu of its place.
pub(super) const KEYED: [(&str, &[Item]); 25] = [
    ("Edit", &EDIT),
    ("Edit", &MORE_KEYS),
    ("Edit > Remove Special", &REMOVE_SPECIAL),
    ("Edit > Audio Clips", &AUDIO_CLIPS),
    ("Edit > Labels", &LABELS),
    ("Edit > Labeled Audio", &LABELED_AUDIO),
    ("Select", &SELECT),
    ("Select > Tracks", &SELECT_TRACKS),
    ("Select > Region", &REGION),
    ("Select > Spectral", &SPECTRAL),
    ("Select > Audio Clips", &SELECT_CLIPS),
    ("Select", &CURSOR_AND_ZERO),
    ("View > Zoom", &ZOOM),
    ("View > Track Size", &TRACK_SIZE),
    ("Transport > Playing", &PLAYING),
    ("Transport > Recording", &RECORDING),
    ("Transport > Cursor to", &CURSOR_TO),
    ("Transport > Looping", &LOOPING),
    ("Tracks > Mute/Unmute", &MUTE_UNMUTE),
    ("Effect", &REPEAT),
    ("Extra > Track", &TRACK_KEYS),
    ("Extra > Selection", KEYS_ONLY.split_at(2).0),
    ("Extra > Transport", KEYS_ONLY.split_at(2).1),
    ("Extra > Selection", &LABEL_MOVES),
    ("Extra > Tools", &super::toolbars::TOOL_KEYS),
];

/// Adds to `requests` the command of each shortcut pressed while no text field has the keyboard
/// focus, with the keys the `session`'s shortcuts give each command; then what a pressed shortcut
/// opens, such as the dialog of an effect with settings.
pub fn shortcuts(ui: &Ui, session: &Session, requests: &mut Vec<Request>) -> Option<Opens> {
    if ui.ctx().text_edit_focused() {
        return None;
    }
    let mut opens = None;
    for command in pressed(ui, &session.shortcuts) {
        opens = run_pressed(command, session, requests).or(opens);
    }
    full_screen_key(ui);
    preferences_key(ui);
    opens
}

/// The commands whose shortcuts were pressed, taking each key press. A focused control that is
/// dragged, such as a slider, keeps Left and Right for itself.
fn pressed(ui: &Ui, shortcuts: &Shortcuts) -> Vec<&'static str> {
    let kept = arrows_kept(ui);
    let mut bound: Vec<(&'static str, KeyboardShortcut)> = Vec::new();
    for binding in shortcuts.bindings() {
        let keys = binding.keys.iter().filter_map(|keys| read(keys));
        let keys = keys.filter(|keys| !(kept && is_arrow(keys)));
        bound.extend(keys.map(|keys| (binding.command, keys)));
    }
    // A shortcut matches while Shift or Alt is held as well, so those with more of them are
    // looked for first.
    let extra =
        |keys: &KeyboardShortcut| u8::from(keys.modifiers.shift) + u8::from(keys.modifiers.alt);
    bound.sort_by_key(|(_, keys)| Reverse(extra(keys)));
    let mut pressed = Vec::new();
    for (command, keys) in bound {
        if ui.input_mut(|input| input.consume_shortcut(&keys)) {
            pressed.push(command);
        }
    }
    pressed
}

/// Whether `keys` is Left or Right alone.
fn is_arrow(keys: &KeyboardShortcut) -> bool {
    let arrow = matches!(keys.logical_key, Key::ArrowLeft | Key::ArrowRight);
    arrow && keys.modifiers.is_none()
}

/// What pressing the shortcut of `command` does, as its menu item does: an item of the File menu
/// opens what it opens, an effect applies at once or opens its dialog, and any other command runs.
fn run_pressed(
    command: &'static str,
    session: &Session,
    requests: &mut Vec<Request>,
) -> Option<Opens> {
    let project = &session.project;
    if let Some(opens) = file_opens(command) {
        return Some(opens).filter(|opens| shortcut_applies(opens, project));
    }
    if let Some(&(name, command)) = ANALYZERS.iter().find(|(_, id)| *id == command) {
        return Some(Opens::Analysis(name, command));
    }
    let effects = session.effects();
    if let Some(effect) = effects.into_iter().find(|effect| effect.command == command) {
        return choose(effect, project, requests);
    }
    requests.push((command, Json::Null));
    None
}

/// Whether the shortcut of what `opens` applies now: File > Export Audio's only while the project
/// has tracks.
fn shortcut_applies(opens: &Opens, project: &Project) -> bool {
    !matches!(opens, Opens::ExportAudio) || !project.tracks.is_empty()
}

/// Menu items that run commands, adding the command of the item chosen to `requests`. Each shows
/// the shortcut its command has now.
pub(super) fn commands(ui: &mut Ui, items: &[Item], requests: &mut Vec<Request>) {
    for item in items {
        let keys = shown(ui, item.command, item.keys);
        if ui::menu_item(ui, &translate(item.name), keys.as_ref()).clicked() {
            requests.push((item.command, Json::Null));
        }
    }
}
