//! The Spectral Selection toolbar's controls: Spectral selection mode, and the two fields it
//! shows, each of which selects frequencies when a number is typed into it followed by Enter.

use super::{Field, MODES};
use crate::model::band::Band;
use crate::model::project::Project;
use crate::model::session::Request;
use crate::shared::json::Json::{self, Number};
use crate::shared::text::translate;
use crate::shared::typed_text::{TIME_WIDTH, typed_text};
use eframe::egui::{Key, Ui};
use openware_native::text::t;
use openware_native::ui;

/// The width in octaves a centre typed while no band is selected gives the band.
const FIRST_WIDTH: f64 = 1.0;

/// The centre in Hz a width typed while no band is selected gives the band.
const FIRST_CENTER: f64 = 1000.0;

/// The Spectral Selection toolbar's controls, and the command one of them asks for.
pub fn toolbar(ui: &mut Ui, project: &Project) -> Option<Request> {
    let shown = project.spectral_selection_mode;
    let mode = MODES.iter().position(|(id, ..)| *id == shown);
    let mode = mode.unwrap_or_default();
    let chosen = mode_box(ui, mode);
    let band = project.selection.band;
    let typed = MODES[mode].2.map(|field| field_box(ui, field, &band));
    chosen.or(typed.into_iter().flatten().next())
}

/// The Spectral selection mode combobox, which renames the fields after what they show.
fn mode_box(ui: &mut Ui, mode: usize) -> Option<Request> {
    let names = MODES.map(|(_, name, _)| translate(name));
    let names = names.each_ref().map(String::as_str);
    let chosen = ui::dropdown(ui, &t("Spectral selection mode"), &names, mode)?;
    let args = Json::object([("mode", MODES[chosen].0.into())]);
    Some(("view.spectral-selection-mode", args))
}

/// A field of the toolbar, named after what it shows, empty while that is not selected. While it
/// has the focus its text can be edited, and Enter asks for the frequencies the text gives.
fn field_box(ui: &mut Ui, field: Field, band: &Band) -> Option<Request> {
    let name = translate(field.name());
    ui.label(&name);
    let shown = || field.value(band).map(reading).unwrap_or_default();
    let (response, text) = typed_text(ui, (&name, TIME_WIDTH), shown);
    let entered = response.lost_focus() && ui.input(|input| input.key_pressed(Key::Enter));
    entered.then(|| ("select.frequencies", typed(field, &text, band)))
}

/// `value` as a field shows it: with at most two decimals, and none that end in 0.
fn reading(value: f64) -> String {
    let text = format!("{value:.2}");
    let text = text.trim_end_matches('0').trim_end_matches('.');
    text.to_string()
}

impl Field {
    /// The field's name, which its label shows.
    fn name(self) -> &'static str {
        match self {
            Field::Low => "Low frequency",
            Field::High => "High frequency",
            Field::Center => "Center frequency",
            Field::Width => "Width",
        }
    }

    /// What the field shows of `band`, while that is selected: Hz, or octaves for Width.
    fn value(self, band: &Band) -> Option<f64> {
        match self {
            Field::Low => band.low,
            Field::High => band.high,
            Field::Center => band.center(),
            Field::Width => band.octaves(),
        }
    }
}

/// The select.frequencies arguments of `text` typed into `field`: the edge it shows, or both
/// edges of the band about the centre with the width typed or kept. Text that is not a number
/// goes to the command as it was typed, which rejects it.
fn typed(field: Field, text: &str, band: &Band) -> Json {
    let Ok(value) = text.trim().parse::<f64>() else {
        let edge = if field == Field::High { "high" } else { "low" };
        return Json::object([(edge, text.into())]);
    };
    let around = match field {
        Field::Low => return Json::object([("low", Number(value))]),
        Field::High => return Json::object([("high", Number(value))]),
        Field::Center => Band::around(value, band.octaves().unwrap_or(FIRST_WIDTH)),
        Field::Width => Band::around(band.center().unwrap_or(FIRST_CENTER), value),
    };
    Json::object(around.members())
}
