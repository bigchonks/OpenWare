//! The Edit menu and its Remove Special, Audio Clips, Labels and Labeled Audio submenus.

use super::editor::copied_text;
use super::menus::{Item, commands, ctrl, ctrl_shift, item};
use crate::features::export::start_editing_tags;
use crate::features::preferences::preferences_item;
use crate::features::tracks::{start_label_editor, typing_item};
use crate::model::clip::PITCH_SPEED_DIALOG;
use crate::model::{history::Step, project::Project, session::Request};
use crate::shared::json::Json;
use crate::shared::keys::{alt, ctrl_alt, shift_alt, shown};
use crate::shared::text::translate;
use eframe::egui::{Key, Ui};
use openware_native::text::{t, t_with};
use openware_native::ui;

/// The Edit menu, whose first two items, Undo and Redo, it names after the step each goes over.
pub(super) const EDIT: [Item; 7] = [
    item("Undo", "history.undo", ctrl(Key::Z)),
    item("Redo", "history.redo", ctrl(Key::Y)),
    item("Cut", "edit.cut", ctrl(Key::X)),
    item("Copy", "edit.copy", ctrl(Key::C)),
    item("Paste", "edit.paste", ctrl(Key::V)),
    item("Delete", "edit.delete", ctrl(Key::K)),
    item("Duplicate", "edit.duplicate", ctrl(Key::D)),
];

/// The names of Undo and Redo with the step each goes over, such as Undo Delete.
const STEP_NAMES: [&str; 2] = ["Undo {name}", "Redo {name}"];

/// Edit > Remove Special.
pub(super) const REMOVE_SPECIAL: [Item; 4] = [
    item("Cut and leave gap", "edit.cut-leave-gap", ctrl_alt(Key::X)),
    item(
        "Delete and leave gap",
        "edit.delete-leave-gap",
        ctrl_alt(Key::K),
    ),
    item("Silence Audio", "edit.silence", ctrl(Key::L)),
    item("Trim Audio", "edit.trim", ctrl(Key::T)),
];

/// Edit > Audio Clips. Rename Clip opens the clip's name for typing, which then runs clip.rename,
/// and Pitch and Speed opens the dialog of the selected clip. Render Pitch and Speed comes last.
pub(super) const AUDIO_CLIPS: [Item; 9] = [
    item("Split", "clip.split", ctrl(Key::I)),
    item("Split New", "clip.split-new", None),
    item("Join", "clip.join", ctrl(Key::J)),
    item("Detach at Silences", "clip.detach-at-silences", None),
    item("Rename Clip", "clip.rename", ctrl(Key::F2)),
    item("Pitch and Speed", PITCH_SPEED_DIALOG, ctrl_shift(Key::P)),
    item("Pitch Up", "clip.pitch-up", alt(Key::ArrowUp)),
    item("Pitch Down", "clip.pitch-down", alt(Key::ArrowDown)),
    item("Render Pitch and Speed", "clip.render-pitch-speed", None),
];

/// Edit > Labels: Add Label at Playback Position is enabled while playing. Each opens the new
/// label's text for typing.
pub(super) const LABELS: [Item; 2] = [
    item("Add Label at Selection", "label.add", ctrl(Key::B)),
    item(
        "Add Label at Playback Position",
        "label.add-at-playback",
        ctrl(Key::M),
    ),
];

/// Edit > Labeled Audio, acting on audio under region labels.
pub(super) const LABELED_AUDIO: [Item; 9] = [
    item("Cut", "edit.labeled-cut", None),
    item("Delete", "edit.labeled-delete", None),
    item(
        "Cut and leave gap",
        "edit.labeled-cut-leave-gap",
        shift_alt(Key::X),
    ),
    item(
        "Delete and leave gap",
        "edit.labeled-delete-leave-gap",
        shift_alt(Key::K),
    ),
    item("Silence Audio", "edit.labeled-silence", None),
    item("Copy", "edit.labeled-copy", shift_alt(Key::C)),
    item("Split", "edit.labeled-split", None),
    item("Join", "edit.labeled-join", None),
    item(
        "Detach at Silences",
        "edit.labeled-detach-at-silences",
        shift_alt(Key::J),
    ),
];

/// Extra > Selection's items that select the time of the next or the previous label.
pub(super) const LABEL_MOVES: [Item; 2] = [
    item(
        "Move to Next Label",
        "select.next-label",
        alt(Key::ArrowRight),
    ),
    item(
        "Move to Previous Label",
        "select.previous-label",
        alt(Key::ArrowLeft),
    ),
];

/// The Edit menu of `project`, adding the command of the item chosen to `requests`. Undo and Redo
/// are named after the step each goes over, such as Undo Delete, and disabled without one.
/// Preferences comes last.
pub(super) fn edit_menu(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    let history = &project.history;
    let steps = [history.undoes(), history.redoes()];
    for ((item, step), template) in EDIT.iter().zip(steps).zip(STEP_NAMES) {
        let name = step_item_name(item, step, template);
        let keys = shown(ui, item.command, item.keys);
        let add = |ui: &mut Ui| ui::menu_item(ui, &name, keys.as_ref());
        if ui.add_enabled_ui(step.is_some(), add).inner.clicked() {
            requests.push((item.command, Json::Null));
        }
    }
    commands(ui, &EDIT[2..], requests);
    ui::submenu(ui, &t("Remove Special"), |ui| {
        commands(ui, &REMOVE_SPECIAL, requests)
    });
    ui::submenu(ui, &t("Audio Clips"), |ui| {
        audio_clips_menu(ui, project, requests)
    });
    ui::submenu(ui, &t("Labels"), |ui| labels_menu(ui, project, requests));
    ui::submenu(ui, &t("Labeled Audio"), |ui| {
        commands(ui, &LABELED_AUDIO, requests)
    });
    if ui::menu_item(ui, &t("Metadata Editor"), None).clicked() {
        start_editing_tags(ui.ctx());
    }
    ui.separator();
    preferences_item(ui);
}

/// The name of Undo or Redo: `template` filled with the name of the `step` it goes over, or the
/// item's own name without one.
fn step_item_name(item: &Item, step: Option<&Step>, template: &str) -> String {
    match step {
        Some(step) => t_with(template, &[("name", &translate(&step.name))]),
        None => translate(item.name),
    }
}

/// Edit > Audio Clips, adding the command of the item chosen to `requests`: Render Pitch and Speed
/// is enabled while a selected clip has its pitch or speed changed.
fn audio_clips_menu(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    let (items, render) = AUDIO_CLIPS.split_at(AUDIO_CLIPS.len() - 1);
    commands(ui, items, requests);
    let stretched = project.selected_stretched();
    ui.add_enabled_ui(stretched, |ui| commands(ui, render, requests));
}

/// Edit > Labels, adding the command of the item chosen to `requests`: Paste Text to New Label
/// adds a label holding the text last cut or copied, and Typing Creates New Labels switches on and
/// off.
fn labels_menu(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    if ui::menu_item(ui, &t("Label Editor"), None).clicked() {
        start_label_editor(ui, project);
    }
    commands(ui, &LABELS[..1], requests);
    let playing = project.transport.playing();
    ui.add_enabled_ui(playing, |ui| commands(ui, &LABELS[1..], requests));
    if ui::menu_item(ui, &t("Paste Text to New Label"), None).clicked() {
        let text = Json::String(copied_text(ui.ctx()));
        requests.push(("label.add", Json::object([("text", text)])));
    }
    typing_item(ui, project, requests);
}
