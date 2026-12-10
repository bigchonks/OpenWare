//! The control a setting of a dialog has: a spinbutton, with a slider beside it when the setting
//! has one, a checkbox, a combobox, radio buttons, or a textbox of a time or of text, each named
//! after the setting's label, in the language the editor is shown in, for the accessibility
//! interface.

use crate::model::field::{Choices, Field, Kind, checked, number};
use crate::shared::json::Json;
use crate::shared::text::translate;
use crate::shared::time::{format_time, parse_time};
use crate::shared::typed_text::{TIME_WIDTH, typed_text};
use eframe::egui::Ui;
use openware_native::ui;

/// The control of the setting `field`, showing its value among `settings`; the value typed or
/// chosen there, if any was. Graphic EQ bands and drawn curves have their effects' own controls.
pub fn field_control(ui: &mut Ui, field: &Field, settings: &Json) -> Option<Json> {
    match field.kind {
        Kind::Number(low, high) => {
            number_field(ui, field, number(settings, field.arg), (low, high))
        }
        Kind::Switch => {
            let mut on = checked(settings, field.arg);
            let changed = ui::checkbox(ui, &translate(field.label), &mut on).changed();
            changed.then_some(Json::Bool(on))
        }
        Kind::Choice(options) => choice_field(ui, field, options, settings.get(field.arg)),
        Kind::Radio(options) => radio_field(ui, field, options, settings.get(field.arg)),
        Kind::Time => time_field(ui, field, number(settings, field.arg)),
        Kind::Text(_) => {
            let text = settings.get(field.arg).and_then(Json::as_str);
            text_field(ui, field, text.unwrap_or_default())
        }
        Kind::Bands(..) | Kind::Curve => None,
    }
}

/// A textbox named after the field's label, showing `seconds` as hh:mm:ss.mmm while it does not
/// have the focus; the time typed, once the text reads as one.
fn time_field(ui: &mut Ui, field: &Field, seconds: f64) -> Option<Json> {
    let shown = || format_time(seconds);
    let label = translate(field.label);
    let (edit, text) = typed_text(ui, (&label, TIME_WIDTH), shown);
    let typed = edit.changed().then(|| parse_time(&text)).flatten();
    typed.map(Json::Number)
}

/// A spinbutton named after the field's label, with a slider of the same name beside it when it
/// has one; the value typed or dragged to, if either changed.
fn number_field(
    ui: &mut Ui,
    field: &Field,
    mut value: f64,
    (low, high): (f64, f64),
) -> Option<Json> {
    let step = if field.whole { 1.0 } else { step(low, high) };
    let label = translate(field.label);
    let spin = ui::Number::new(&label, &mut value, low..=high).step(step);
    let mut changed = spin.show(ui).changed();
    if field.slider {
        let slider = ui::Slider::new(&label, &mut value, low..=high);
        changed |= slider.show(ui).changed();
    }
    changed.then_some(Json::Number(value))
}

/// How far Up and Down move a number from `low` to `high` that is not whole: a thousandth of
/// its range in a power of ten, from 0.001 to 1, which also decides the decimals it shows.
fn step(low: f64, high: f64) -> f64 {
    let power = ((high - low).abs().max(1e-9).log10().floor() - 3.0).clamp(-3.0, 0.0);
    10f64.powf(power)
}

/// A combobox named after the field's label, showing the option that gives `value`; the value of
/// the option chosen, if one was.
fn choice_field(
    ui: &mut Ui,
    field: &Field,
    options: &[(&str, &str)],
    value: Option<&Json>,
) -> Option<Json> {
    let names: Vec<String> = options.iter().map(|(name, _)| translate(name)).collect();
    let names: Vec<&str> = names.iter().map(String::as_str).collect();
    let shown = value.and_then(|value| field.option_index(value));
    let label = translate(field.label);
    let chosen = ui::dropdown(ui, &label, &names, shown.unwrap_or_default())?;
    Some(field.option(chosen))
}

/// A radio button named after each option, the one that gives `value` selected; the value of the
/// option chosen, if one was.
fn radio_field(ui: &mut Ui, field: &Field, options: Choices, value: Option<&Json>) -> Option<Json> {
    let shown = value.and_then(|value| field.option_index(value));
    let mut chosen = None;
    ui.horizontal(|ui| {
        for (index, (name, _)) in options.iter().enumerate() {
            if ui::radio(ui, &translate(name), shown == Some(index)).clicked() {
                chosen = Some(index);
            }
        }
    });
    chosen.map(|index| field.option(index))
}

/// A textbox named after the field's label, showing `text`; the text typed, if it changed.
fn text_field(ui: &mut Ui, field: &Field, text: &str) -> Option<Json> {
    let mut text = text.to_string();
    let edit = ui::text_field(ui, &translate(field.label), &mut text);
    edit.changed().then(|| Json::from(text.as_str()))
}
