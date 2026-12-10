//! The Mixer, a window of channel strips beside the main window, one per audio track
//! (audio.mixer).

#[cfg(test)]
mod tests;

use crate::model::{project::Track, session::Request};
use crate::shared::mix_controls::{GAIN, Lying, PAN, slider, toggles};
use crate::shared::part::expose_bounds;
use eframe::egui::{Label, Sense, Stroke, StrokeKind, Ui, vec2};
use openware_native::{text::t, ui};

/// How long a strip's upright Gain slider is.
const FADER_LENGTH: f32 = 170.0;

/// The Mixer while `open`: a strip per audio track of `tracks` in project order; then the
/// commands its strips ask for, as the tracks' control panels do. Its close button closes it.
pub fn mixer_dialog(ui: &Ui, tracks: &[Track], open: &mut bool) -> Vec<Request> {
    let mut requests = Vec::new();
    ui::window(ui.ctx(), &t("Mixer"), open, |ui| {
        ui.horizontal(|ui| {
            let audio = tracks.iter().enumerate();
            for (index, track) in audio.filter(|(_, track)| track.labels.is_none()) {
                requests.extend(strip(ui, track, index));
            }
        });
    });
    requests
}

/// The channel strip of the track at `index`, a group named after it: its name, its Pan slider,
/// Mute and Solo toggles, upright Gain slider and level meter; then the commands they ask for.
fn strip(ui: &mut Ui, track: &Track, index: usize) -> Vec<Request> {
    ui::group(ui, &track.name, |ui| {
        let strip = ui.vertical(|ui| {
            ui.add(Label::new(&track.name).truncate());
            let both = (track, index);
            let mut requests = Vec::from_iter(slider(ui, &PAN, both, Lying::Across));
            requests.extend(ui.horizontal(|ui| toggles(ui, track, index)).inner);
            let fader = ui.horizontal(|ui| {
                let gain = slider(ui, &GAIN, both, Lying::Upright(FADER_LENGTH));
                meter(ui);
                gain
            });
            requests.extend(fader.inner);
            requests
        });
        expose_bounds(ui, ui.min_rect());
        strip.inner
    })
}

/// The strip's level meter beside its Gain slider, an empty trough while nothing plays through a
/// device.
fn meter(ui: &mut Ui) {
    let width = ui::size("space-2");
    let rect = ui
        .allocate_exact_size(vec2(width, FADER_LENGTH), Sense::hover())
        .0;
    let stroke = Stroke::new(1.0, ui::color(ui, "text-muted"));
    let corner = ui::size("radius-small");
    let painter = ui.painter();
    painter.rect_filled(rect, corner, ui::color(ui, "surface-sunken"));
    painter.rect_stroke(rect, corner, stroke, StrokeKind::Inside);
}
