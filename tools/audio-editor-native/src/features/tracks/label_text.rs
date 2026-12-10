//! A label's text while it is edited, opening a new label's text for typing, and Typing Creates
//! New Labels (audio.labels).

use crate::model::label::Label;
use crate::model::preferences::TYPE_TO_LABEL;
use crate::model::project::Project;
use crate::model::session::Request;
use crate::shared::json::Json;
use eframe::egui::{Context, Event, Id, Key, Rect, Ui, UiBuilder};
use openware_native::text::t;
use openware_native::ui;

/// The label whose text is being edited, by its track and its index there, and the text typed.
#[derive(Clone)]
struct Editing {
    label: [usize; 2],
    text: String,
}

fn editing_id() -> Id {
    Id::unique("label text")
}

/// Opens the text of the label `label` names by its track and index for typing, starting from
/// `text`.
pub(super) fn open_text(context: &Context, label: [usize; 2], text: &str) {
    let text = text.to_string();
    context.data_mut(|data| data.insert_temp(editing_id(), Editing { label, text }));
}

/// The Label text textbox over `text_box` while the text of `label`, the one `at` names, is
/// edited; then the label.set that keeps the text once editing ends, or None while the label's
/// text is not edited.
pub(super) fn label_text(
    ui: &mut Ui,
    text_box: Rect,
    (label, at): (&Label, [usize; 2]),
) -> Option<Option<Request>> {
    let editing = ui.data(|data| data.get_temp::<Editing>(editing_id()));
    let editing = editing.filter(|editing| editing.label == at)?;
    Some(edit_text(ui, text_box, editing, label))
}

/// The arguments of label.set for the label `label` names by its track and index, with `more`.
pub(super) fn label_args<const N: usize>(
    [track, label]: [usize; 2],
    more: [(&str, Json); N],
) -> Json {
    let at = |index: usize| Json::Number(index as f64);
    let named = [("track", at(track)), ("label", at(label))];
    Json::object(named.into_iter().chain(more))
}

/// The Label text textbox over the text box of `label` while `editing` edits its text: Enter, or
/// a click elsewhere, keeps the text and Escape cancels; then the label.set that keeps it.
fn edit_text(ui: &mut Ui, text_box: Rect, mut editing: Editing, label: &Label) -> Option<Request> {
    // The field is at least wide enough for a few words, however short the label's text.
    let width = text_box.width().max(120.0);
    let place = UiBuilder::new().max_rect(text_box.with_max_x(text_box.left() + width));
    let name = t("Label text");
    let field = ui::TextField::new(&name, &mut editing.text).width(width);
    let response = ui.scope_builder(place, |ui| field.show(ui)).inner;
    if !response.lost_focus() {
        response.request_focus();
        ui.data_mut(|data| data.insert_temp(editing_id(), editing));
        return None;
    }
    ui.data_mut(|data| data.remove::<Editing>(editing_id()));
    let escape = ui.input(|input| input.key_pressed(Key::Escape));
    let text = ("text", Json::from(editing.text.as_str()));
    let kept = !escape && editing.text != label.text;
    kept.then(|| ("label.set", label_args(editing.label, [text])))
}

/// Opens for typing the text of the label that label.add or label.add-at-playback among
/// `requests`, which have not run yet, is about to add to `project`.
pub fn begin_label_text(context: &Context, requests: &[Request], project: &Project) {
    let added = requests.iter().find_map(|request| adding(project, request));
    let Some((start, args)) = added else {
        return;
    };
    let text = args.get("text").and_then(Json::as_str).unwrap_or_default();
    open_text(context, project.new_label_place(start), text);
}

/// Where the label `request` adds to `project` starts, with its arguments, if it adds one.
fn adding<'a>(project: &Project, (command, args): &'a Request) -> Option<(f64, &'a Json)> {
    let transport = &project.transport;
    match *command {
        "label.add" => Some((project.selection.start, args)),
        "label.type" => project
            .types_labels()
            .then_some((project.selection.start, args)),
        "label.add-at-playback" => transport.playing().then_some((transport.position, args)),
        _ => None,
    }
}

/// The Typing Creates New Labels menu item, a menuitemcheckbox that switches Type to create a
/// label of Preferences on and off, adding the preferences.set that does to `requests`.
pub fn typing_item(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    let on = project.preferences.checked(TYPE_TO_LABEL);
    if ui::check_item(ui, &t("Typing Creates New Labels"), on, None).clicked() {
        let typing = Json::object([(TYPE_TO_LABEL, Json::Bool(!on))]);
        requests.push(("preferences.set", typing));
    }
}

/// While Type to create a label is on, no text field has the keyboard focus and an audio track of
/// `project` is selected, adds to `requests` the label.type of the character typed, which adds a
/// label at the selection starting with it, unless a shortcut, whose command `requests` would
/// then hold, took the key.
pub fn type_to_label(ui: &Ui, project: &Project, requests: &mut Vec<Request>) {
    if !project.types_labels() || ui.ctx().text_edit_focused() || !requests.is_empty() {
        return;
    }
    let text = |event: &Event| match event {
        Event::Text(text) => Some(text.clone()),
        _ => None,
    };
    let typed = ui.input(|input| input.events.iter().find_map(text));
    let printable = |text: &String| text.chars().all(|c| !c.is_whitespace() && !c.is_control());
    if let Some(typed) = typed.filter(|typed| !typed.is_empty() && printable(typed)) {
        requests.push(("label.type", Json::object([("text", Json::String(typed))])));
    }
}
