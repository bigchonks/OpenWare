//! Periodic waveforms, which the generators that make tones share: the Waveform combobox, and an
//! oscillator whose frequency and level may change as it goes.

use crate::model::effect::Field;
use crate::shared::json::Json;
use std::f64::consts::{PI, TAU};

/// The Waveform combobox: Sine, the default, Square, Sawtooth, Square, no alias, and Triangle.
pub const WAVEFORM: Field = Field::choice(
    "waveform",
    "Waveform",
    &[
        ("Sine", "sine"),
        ("Square", "square"),
        ("Sawtooth", "sawtooth"),
        ("Square, no alias", "square-no-alias"),
        ("Triangle", "triangle"),
    ],
);

/// The waveform the settings' Waveform names.
pub fn chosen(settings: &Json) -> &str {
    let waveform = settings.get(WAVEFORM.arg).and_then(Json::as_str);
    waveform.unwrap_or_default()
}

/// A waveform's level, from -1 to 1, at a point of its period, from 0 at its start to 1 at its
/// end, given the number of the highest harmonic below half the rate.
type Shape = fn(f64, u32) -> f64;

/// The shape of the waveform the Waveform combobox names `name`; Sine for any other.
fn shape(name: &str) -> Shape {
    match name {
        "square" => |cycle, _| if cycle < 0.5 { 1.0 } else { -1.0 },
        "sawtooth" => |cycle, _| 2.0 * ((cycle + 0.5) % 1.0) - 1.0,
        "square-no-alias" => square_without_alias,
        "triangle" => |cycle, _| 1.0 - 4.0 * ((cycle + 0.25) % 1.0 - 0.5).abs(),
        _ => |cycle, _| (TAU * cycle).sin(),
    }
}

/// A square wave made of its odd harmonics up to number `top`, so none lies above half the rate.
fn square_without_alias(cycle: f64, top: u32) -> f64 {
    let harmonics = (1..=top.max(1)).step_by(2).map(f64::from);
    let sum: f64 = harmonics
        .map(|harmonic| (TAU * harmonic * cycle).sin() / harmonic)
        .sum();
    4.0 / PI * sum
}

/// `frames` samples at `rate` of the waveform the Waveform combobox names `name`, whose frequency
/// in Hz and peak level `at` gives at each point, from 0 at the start to 1 at the end. A frequency
/// above half the rate plays at half the rate.
pub fn oscillate(name: &str, frames: usize, rate: f64, at: impl Fn(f64) -> (f64, f64)) -> Vec<f32> {
    let shape = shape(name);
    let mut cycle = 0.0;
    let sample = |frame: usize| {
        let (frequency, level) = at(frame as f64 / frames as f64);
        let frequency = frequency.min(rate / 2.0);
        let sample = level * shape(cycle, (rate / 2.0 / frequency) as u32);
        cycle = (cycle + frequency / rate) % 1.0;
        sample as f32
    };
    (0..frames).map(sample).collect()
}

/// The frequency in Hz of a MIDI pitch, 69 being A4 at 440 Hz.
pub fn pitch_frequency(pitch: f64) -> f64 {
    440.0 * 2.0_f64.powf((pitch - 69.0) / 12.0)
}
