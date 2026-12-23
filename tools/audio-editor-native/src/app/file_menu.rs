//! The File menu and its shortcuts.

use super::menus::{Opens, ctrl};
use crate::features::note_tracks::MidiFile;
use crate::features::send_to::send_to_menu;
use crate::features::{project::Action, tracks::LabelFile, workspace::choose_raw};
use crate::model::project::Project;
use crate::model::session::Request;
use crate::shared::keys::shown;
use crate::shared::text::translate;
use eframe::egui::{Key, KeyboardShortcut, Modifiers, Ui};
use openware_native::app::CAN_CLOSE;
use openware_native::text::t;
use openware_native::ui;

/// File > Import > Audio's shortcut, Ctrl+Shift+I.
const IMPORT_AUDIO: KeyboardShortcut =
    KeyboardShortcut::new(Modifiers::COMMAND.plus(Modifiers::SHIFT), Key::I);

/// File > Export Audio's shortcut, Ctrl+Shift+E.
const EXPORT_AUDIO: KeyboardShortcut =
    KeyboardShortcut::new(Modifiers::COMMAND.plus(Modifiers::SHIFT), Key::E);

/// An item of the File menu: its name, the id the Shortcuts page knows it by, its factory
/// shortcut and what it opens.
type FileItem = (&'static str, &'static str, Option<KeyboardShortcut>, Opens);

/// The items of the project: those before Export Audio, then Exit, last, which a page of a browser
/// has not.
const PROJECT: [FileItem; 7] = [
    ("New", "file.new", ctrl(Key::N), project(Action::New)),
    ("Open", "file.open", ctrl(Key::O), project(Action::Open)),
    (
        "Close Project",
        "file.close",
        ctrl(Key::W),
        project(Action::Close),
    ),
    (
        "Save Project",
        "file.save",
        ctrl(Key::S),
        project(Action::Save),
    ),
    (
        "Save Project As",
        "file.save-as",
        None,
        project(Action::SaveAs),
    ),
    (
        "Backup Project",
        "file.backup",
        None,
        project(Action::Backup),
    ),
    ("Exit", "file.exit", ctrl(Key::Q), project(Action::Exit)),
];

/// File > Export Audio.
const EXPORT: FileItem = (
    "Export Audio",
    "file.export-audio",
    Some(EXPORT_AUDIO),
    Opens::ExportAudio,
);

/// File > Import > Audio.
const IMPORT: FileItem = (
    "Audio",
    "file.import-audio",
    Some(IMPORT_AUDIO),
    Opens::ImportAudio,
);

const fn project(action: Action) -> Opens {
    Opens::Project(action)
}

/// The File menu, with Export Audio disabled while the project has no tracks, adding the command
/// of what is sent to the app chosen in Send To to `requests`; what the item chosen opens.
pub fn file_menu(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) -> Option<Opens> {
    let mut chosen = project_items(ui, &PROJECT[..6]);
    let keys = shown(ui, EXPORT.1, EXPORT.2);
    let export = |ui: &mut Ui| ui::menu_item(ui, &translate(EXPORT.0), keys.as_ref());
    if ui
        .add_enabled_ui(!project.tracks.is_empty(), export)
        .inner
        .clicked()
    {
        chosen = Some(Opens::ExportAudio);
    }
    send_to_menu(ui, project, requests);
    ui::submenu(ui, &t("Export Other"), |ui| {
        chosen = export_other(ui, project).or(chosen);
    });
    ui::submenu(ui, &t("Import"), |ui| {
        chosen = import_items(ui, project).or(chosen);
    });
    let exit = if CAN_CLOSE { &PROJECT[6..] } else { &[] };
    project_items(ui, exit).or(chosen)
}

/// File > Export Other: Export Labels, disabled while the project has no labels, and Export
/// MIDI, disabled while it has no note tracks; what the item chosen opens.
fn export_other(ui: &mut Ui, project: &Project) -> Option<Opens> {
    let tracks = project.tracks.iter();
    let labels = tracks.clone().filter_map(|track| track.labels.as_ref());
    let labels = labels.flatten().next().is_some();
    let notes = tracks.clone().any(|track| track.notes.is_some());
    let items = [
        ("Export Labels", labels, Opens::LabelFile(LabelFile::Export)),
        ("Export MIDI", notes, Opens::MidiFile(MidiFile::Export)),
    ];
    let mut chosen = None;
    for (name, enabled, opens) in items {
        let item = |ui: &mut Ui| ui::menu_item(ui, &translate(name), None);
        if ui.add_enabled_ui(enabled, item).inner.clicked() {
            chosen = Some(opens);
        }
    }
    chosen
}

/// File > Import: Audio, Labels, MIDI and Raw Data; what the item chosen opens.
fn import_items(ui: &mut Ui, project: &Project) -> Option<Opens> {
    let mut chosen = None;
    let keys = shown(ui, IMPORT.1, IMPORT.2);
    if ui::menu_item(ui, &translate(IMPORT.0), keys.as_ref()).clicked() {
        chosen = Some(IMPORT.3);
    }
    if ui::menu_item(ui, &t("Labels"), None).clicked() {
        chosen = Some(Opens::LabelFile(LabelFile::Import));
    }
    if ui::menu_item(ui, &t("MIDI"), None).clicked() {
        chosen = Some(Opens::MidiFile(MidiFile::Import));
    }
    if ui::menu_item(ui, &t("Raw Data"), None).clicked() {
        choose_raw(ui, project.rate);
    }
    chosen
}

/// Menu items of the project, each showing the shortcut it has now; what the item chosen does.
fn project_items(ui: &mut Ui, items: &[FileItem]) -> Option<Opens> {
    let mut chosen = None;
    for (name, id, keys, opens) in items {
        let keys = shown(ui, id, *keys);
        if ui::menu_item(ui, &translate(name), keys.as_ref()).clicked() {
            chosen = Some(*opens);
        }
    }
    chosen
}

/// The File menu's items that open something, in menu order, each with its place in the menus.
pub(super) fn file_items() -> impl Iterator<Item = (&'static str, FileItem)> {
    let offered = PROJECT
        .into_iter()
        .filter(|item| CAN_CLOSE || item.1 != "file.exit");
    let project = offered.map(|item| ("File", item));
    project.chain([("File", EXPORT), ("File > Import", IMPORT)])
}

/// What the item of the File menu the Shortcuts page knows as `id` opens, if one does.
pub fn file_opens(id: &str) -> Option<Opens> {
    let mut items = file_items();
    items.find(|(_, item)| item.1 == id).map(|(_, item)| item.3)
}
