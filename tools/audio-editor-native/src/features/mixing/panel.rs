//! A track's Mute, Solo and Effects buttons and its Gain and Pan sliders, in its control panel.

use crate::model::{project::Track, session::Request};
use crate::shared::json::Json::{self, Number};
use crate::shared::mix_controls::{GAIN, Lying, PAN, slider, toggles};
use eframe::egui::Ui;
use openware_native::text::t;
use openware_native::{icons, ui};

/// The Mute and Solo toggles and the Effects button of the track at `index` in a row, then its
/// Gain and Pan sliders below them; then the commands they ask for.
pub fn mix_controls(ui: &mut Ui, track: &Track, index: usize) -> Vec<Request> {
    let buttons = ui.horizontal(|ui| {
        let mut requests = toggles(ui, track, index);
        if ui::small_icon_button(ui, icons::SLIDERS_HORIZONTAL, &t("Effects")).clicked() {
            let args = Json::object([("track", Number(index as f64))]);
            requests.push(("track.effects", args));
        }
        requests
    });
    let mut requests = buttons.inner;
    for control in [&GAIN, &PAN] {
        requests.extend(slider(ui, control, (track, index), Lying::Across));
    }
    requests
}
