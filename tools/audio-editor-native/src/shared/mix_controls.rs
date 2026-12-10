//! A track's Mute and Solo toggles and its Gain and Pan sliders, which its control panel and its
//! strip in the Mixer both show.

use crate::model::{mixing::Mix, project::Track, session::Request};
use crate::shared::json::Json::{self, Number};
use crate::shared::text::translate;
use eframe::egui::{Key, Ui};
use openware_native::text::{t, t_with};
use openware_native::{icons, ui};

/// A slider of a track: its name, the command it runs with its value as `arg`, the value in the
/// track's mix, its range, how far an arrow key and Page Up or Page Down move it, and how it reads.
pub struct Control {
    name: &'static str,
    command: &'static str,
    arg: &'static str,
    value: fn(&Mix) -> f64,
    range: (f64, f64),
    step: f64,
    page: f64,
    reads: fn(f64) -> String,
}

pub const GAIN: Control = Control {
    name: "Gain",
    command: "track.gain",
    arg: "gain",
    value: |mix| mix.gain,
    range: (-36.0, 36.0),
    step: 0.5,
    page: 6.0,
    reads: |gain| format!("{gain:+.1} dB"),
};

pub const PAN: Control = Control {
    name: "Pan",
    command: "track.pan",
    arg: "pan",
    value: |mix| mix.pan,
    range: (-100.0, 100.0),
    step: 10.0,
    page: 10.0,
    reads: |pan| match pan {
        0.0 => t("Center"),
        _ if pan < 0.0 => t_with("{percent}% Left", &[("percent", &format!("{:.0}", -pan))]),
        _ => t_with("{percent}% Right", &[("percent", &format!("{pan:.0}"))]),
    },
};

/// The Mute and Solo toggles of the track at `index`, small icon buttons in a row, pressed while
/// it is muted or soloed; then the commands they ask for.
pub fn toggles(ui: &mut Ui, track: &Track, index: usize) -> Vec<Request> {
    let mix = track.mix;
    let toggles = [
        (icons::VOLUME_X, "Mute", "track.mute", mix.mute),
        (icons::HEADPHONES, "Solo", "track.solo", mix.solo),
    ];
    let mut requests = Vec::new();
    for (icon, name, command, on) in toggles {
        if ui::small_toggle_icon_button(ui, icon, &translate(name), on).clicked() {
            requests.push((command, Json::object([("track", Number(index as f64))])));
        }
    }
    requests
}

/// Which way a slider of a track lies.
#[derive(Clone, Copy, PartialEq)]
pub enum Lying {
    Across,
    /// Upright, as a fader, this long.
    Upright(f32),
}

/// The slider `control` of `track`, the track at its index, lying as `lying` says; its reading
/// is its tooltip and accessible value. Then the command its move asks for: by the pointer, the
/// arrow keys, Page Up and Page Down, or a double-click, which resets it to 0.
pub fn slider(
    ui: &mut Ui,
    control: &Control,
    (track, index): (&Track, usize),
    lying: Lying,
) -> Option<Request> {
    let value = (control.value)(&track.mix);
    let (mut moved, (low, high)) = (value, control.range);
    let name = translate(control.name);
    let slider = ui::Slider::new(&name, &mut moved, low..=high).step(control.step);
    let response = match lying {
        Lying::Across => slider.show(ui),
        Lying::Upright(length) => slider.vertical().length(length).show(ui),
    };
    let reading = (control.reads)(value);
    ui.ctx()
        .accesskit_node_builder(response.id, |node| node.set_value(reading.as_str()));
    if response.has_focus() {
        moved = (moved + pages(ui) * control.page).clamp(low, high);
    }
    if response.double_clicked() {
        moved = 0.0;
    }
    let values: [(&str, &dyn std::fmt::Display); 2] = [("name", &name), ("reading", &reading)];
    response.on_hover_text(t_with("{name}: {reading}", &values));
    let args = Json::object([
        ("track", Number(index as f64)),
        (control.arg, Number(moved)),
    ]);
    (moved != value).then_some((control.command, args))
}

/// How many pages Page Up and Page Down, pressed on a focused slider, move it up.
fn pages(ui: &Ui) -> f64 {
    let presses = |key| ui.input(|input| input.num_presses(key) as f64);
    presses(Key::PageUp) - presses(Key::PageDown)
}
