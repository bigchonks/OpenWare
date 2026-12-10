//! The row each setting has in an effect's dialog: a spinbutton, with a slider beside it when the
//! setting has one, a checkbox, a combobox, or a textbox of a time or of text.
//! Graphic EQ bands are vertical sliders.

use super::curve_field::curve_field;
use crate::model::effect::{Effect, Field, Kind, number};
use crate::model::project::Project;
use crate::shared::field_controls::field_control;
use crate::shared::{json::Json, text::translate};
use eframe::egui::Ui;
use openware_native::{text::t, text::t_with, ui};

/// The settings form of `effect`, a row per setting showing its value among `settings`, each
/// disabled unless the effect enables it; what is typed or chosen in one goes into `settings`,
/// and the fields that follow it follow.
pub(super) fn settings_form(ui: &mut Ui, effect: &Effect, project: &Project, settings: &mut Json) {
    ui::form(ui, &translate(effect.name), |form| {
        for field in effect.fields {
            let enabled = (effect.enables)(settings, field.arg);
            if let Some(value) = row(form, field, settings, enabled) {
                let typed = Json::object([(field.arg, value)]);
                effect.type_in(project, settings, &typed);
            }
        }
    });
}

/// The setting `field`'s row, showing its value among `settings`: its label, unless it is a
/// checkbox, then its control, disabled unless `enabled`; the value typed or chosen there, if any
/// was.
fn row(form: &mut ui::Form, field: &Field, settings: &Json, enabled: bool) -> Option<Json> {
    let switch = matches!(field.kind, Kind::Switch);
    let label = if switch { "" } else { field.label };
    form.row(&translate(label), |ui| {
        ui.add_enabled_ui(enabled, |ui| control(ui, field, settings))
            .inner
    })
}

/// The setting `field`'s control: graphic EQ bands, a drawn curve, or the control a setting of
/// any dialog has.
fn control(ui: &mut Ui, field: &Field, settings: &Json) -> Option<Json> {
    match field.kind {
        Kind::Bands(bands, range) => bands_field(ui, bands, range, settings.get(field.arg)),
        Kind::Curve => curve_field(ui, field, settings),
        _ => field_control(ui, field, settings),
    }
}

/// 1 dB-step vertical sliders per band, then Flatten (all 0) and Invert; gains if changed.
fn bands_field(
    ui: &mut Ui,
    bands: &[&str],
    range: (f64, f64),
    gains: Option<&Json>,
) -> Option<Json> {
    let gain = |band: &&str| gains.map_or(0.0, |gains| number(gains, band));
    let mut values: Vec<f64> = bands.iter().map(gain).collect();
    let mut changed = false;
    ui.vertical(|ui| {
        ui.horizontal(|ui| {
            for (band, value) in bands.iter().zip(&mut values) {
                let name = band_name(band);
                let slider = ui::Slider::new(&name, value, range.0..=range.1)
                    .vertical()
                    .step(1.0);
                changed |= slider.show(ui).on_hover_text(name).changed();
            }
        });
        let (flatten, invert) = (ui::button(ui, &t("Flatten")), ui::button(ui, &t("Invert")));
        let turned = |value: &mut f64| *value = if flatten.clicked() { 0.0 } else { -*value };
        if flatten.clicked() || invert.clicked() {
            values.iter_mut().for_each(turned);
            changed = true;
        }
    });
    let gains = bands
        .iter()
        .zip(values)
        .map(|(band, value)| (*band, Json::Number(value)));
    changed.then(|| Json::object(gains))
}

/// The Factory Presets submenu (disabled None if empty); the chosen preset's settings.
pub(super) fn factory_presets(ui: &mut Ui, effect: &Effect) -> Option<Json> {
    let mut chosen = None;
    ui::submenu(ui, &t("Factory Presets"), |ui| {
        let presets = (effect.factory)();
        if presets.is_empty() {
            ui.add_enabled_ui(false, |ui| ui::menu_item(ui, &t("None"), None));
        }
        for (name, values) in presets {
            if ui::menu_item(ui, &translate(name), None).clicked() {
                chosen = Some(values);
            }
        }
    });
    chosen
}

/// The band at `band` Hz named as 31 Hz or 1.25 kHz.
fn band_name(band: &str) -> String {
    let frequency: f64 = band.parse().unwrap_or_default();
    match frequency < 1000.0 {
        true => t_with("{frequency} Hz", &[("frequency", &frequency)]),
        false => t_with("{frequency} kHz", &[("frequency", &(frequency / 1000.0))]),
    }
}
