//! The dialog that names a new label while Use dialog for the name of a new label is checked: it
//! is named after the command that adds the label and holds a Label text textbox, OK and Cancel.

use crate::model::preferences::NAME_LABELS_IN_DIALOG;
use crate::model::{project::Project, session::Request};
use crate::shared::json::Json;
use crate::shared::text::translate;
use crate::shared::value_dialog::{entered, value_dialog};
use eframe::egui::{Context, Id, Ui};
use openware_native::text::t;
use openware_native::ui;

/// The label the dialog names: the command that adds it, the dialog's title and the text typed.
#[derive(Clone)]
struct Naming {
    command: &'static str,
    title: &'static str,
    text: String,
}

fn naming_id() -> Id {
    Id::unique("New label name")
}

/// Whether the dialog is open.
pub fn naming_label(context: &Context) -> bool {
    context.data(|data| data.get_temp::<Naming>(naming_id()).is_some())
}

/// The title of the dialog that names the label `request` adds to `project`, if it adds one now.
fn adding(project: &Project, (command, _): &Request) -> Option<&'static str> {
    match *command {
        "label.add" => Some("Add Label at Selection"),
        "label.type" => project.types_labels().then_some("Add Label at Selection"),
        "label.add-at-playback" => project
            .transport
            .playing()
            .then_some("Add Label at Playback Position"),
        _ => None,
    }
}

/// While Use dialog for the name of a new label is checked, takes out of `requests`, which have
/// not run yet, the first command that adds a label to `project`, and opens the dialog for it,
/// starting from the text the command holds.
pub fn name_new_labels(context: &Context, project: &Project, requests: &mut Vec<Request>) {
    if !project.preferences.checked(NAME_LABELS_IN_DIALOG) {
        return;
    }
    let found = requests.iter().enumerate().find_map(|(at, request)| {
        let title = adding(project, request)?;
        Some((at, title))
    });
    let Some((at, title)) = found else {
        return;
    };
    let (command, args) = requests.remove(at);
    let text = args.get("text").and_then(Json::as_str).unwrap_or_default();
    let text = text.to_string();
    let naming = Naming {
        command,
        title,
        text,
    };
    context.data_mut(|data| data.insert_temp(naming_id(), naming));
}

/// The dialog while it is open; then the command that adds the label with the text typed, once
/// Enter or OK keeps it. Cancel and Escape add no label.
pub fn label_name_dialog(ui: &Ui) -> Option<Request> {
    let naming = ui.data(|data| data.get_temp::<Naming>(naming_id()))?;
    let named = value_dialog(
        ui,
        (naming_id(), naming.title),
        |ui, naming: &mut Naming| {
            let field = ui::form(ui, &translate(naming.title), |form| {
                form.text(&t("Label text"), &mut naming.text)
            });
            entered(ui, &field)
        },
    )?;
    let text = Json::String(named.text);
    Some((named.command, Json::object([("text", text)])))
}
