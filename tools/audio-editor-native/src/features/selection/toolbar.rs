//! The Selection toolbar's controls: the Selection mode, and the two fields it shows, each of
//! which sets the selection when a time is typed into it followed by Enter.

use super::{Field, MODES, parse_time};
use crate::model::project::{Project, Selection};
use crate::model::session::Request;
use crate::shared::text::translate;
use crate::shared::typed_text::{TIME_WIDTH, typed_text};
use crate::shared::{json::Json, time::format_time};
use eframe::egui::{Key, Ui};
use openware_native::text::t;
use openware_native::ui;

/// The Selection toolbar's controls, and the command one of them asks for.
pub fn toolbar(ui: &mut Ui, project: &Project) -> Option<Request> {
    let shown = project.selection_mode;
    let mode = MODES.iter().position(|(id, ..)| *id == shown);
    let mode = mode.unwrap_or_default();
    let chosen = mode_box(ui, mode);
    let fields = MODES[mode].2;
    let typed = fields.map(|field| field_box(ui, field, fields, &project.selection));
    chosen.or(typed.into_iter().flatten().next())
}

/// The Selection mode combobox, which renames the fields after what they show.
fn mode_box(ui: &mut Ui, mode: usize) -> Option<Request> {
    let names = MODES.map(|(_, name, _)| translate(name));
    let names = names.each_ref().map(String::as_str);
    let chosen = ui::dropdown(ui, &t("Selection mode"), &names, mode)?;
    let args = Json::object([("mode", MODES[chosen].0.into())]);
    Some(("view.selection-mode", args))
}

/// A field of the Selection toolbar, named after what it shows. While it has the focus its text
/// can be edited, and Enter asks for the selection the text gives.
fn field_box(
    ui: &mut Ui,
    field: Field,
    fields: [Field; 2],
    selection: &Selection,
) -> Option<Request> {
    let name = translate(field.name());
    ui.label(&name);
    let shown = || format_time(field.value(selection));
    let (response, text) = typed_text(ui, (&name, TIME_WIDTH), shown);
    let entered = response.lost_focus() && ui.input(|input| input.key_pressed(Key::Enter));
    entered.then(|| ("select.time", typed(fields, field, &text, selection)))
}

impl Field {
    /// The field's name, which its label shows.
    fn name(self) -> &'static str {
        match self {
            Field::Start => "Selection start",
            Field::End => "Selection end",
            Field::Length => "Selection length",
            Field::Center => "Selection center",
        }
    }

    fn value(self, selection: &Selection) -> f64 {
        let (start, end) = (selection.start, selection.end);
        match self {
            Field::Start => start,
            Field::End => end,
            Field::Length => end - start,
            Field::Center => (start + end) / 2.0,
        }
    }
}

/// The select.time arguments of a time typed into `field`: what that field shows changes, and the
/// other field of `fields` keeps what it shows. Text that is not a time goes to the command as it
/// was typed, which rejects it.
pub(super) fn typed(fields: [Field; 2], field: Field, text: &str, selection: &Selection) -> Json {
    let Some(value) = parse_time(text) else {
        let edge = if field == Field::Start {
            "start"
        } else {
            "end"
        };
        return Json::object([(edge, text.into())]);
    };
    let (start, end) = (selection.start, selection.end);
    let (length, center) = (end - start, (start + end) / 2.0);
    let other = if fields[0] == field {
        fields[1]
    } else {
        fields[0]
    };
    let edges = match (field, other) {
        (Field::Start, Field::Length) => [Some(value), Some(value + length)],
        (Field::Start, _) => [Some(value), None],
        (Field::End, Field::Length) => [Some(value - length), Some(value)],
        (Field::End, _) => [None, Some(value)],
        (Field::Length, Field::Start) => [None, Some(start + value)],
        (Field::Length, Field::End) => [Some(end - value), None],
        (Field::Length, _) => [Some(center - value / 2.0), Some(center + value / 2.0)],
        (Field::Center, _) => [Some(value - length / 2.0), Some(value + length / 2.0)],
    };
    let [start, end] = edges.map(|edge| edge.map_or(Json::Null, Json::Number));
    Json::object([("start", start), ("end", end)])
}
