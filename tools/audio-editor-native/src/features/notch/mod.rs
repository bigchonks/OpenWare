//! Notch Filter, which removes one narrow band of frequencies (audio.notch).

#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::session::Command;
use crate::shared::filter::{Section, filter};
use crate::shared::json::Json;

/// The largest setting the spinbuttons take: the largest single-precision number.
const LARGEST: f64 = f32::MAX as f64;

/// Notch Filter, in Effect > EQ and Filters; its dialog applies it.
pub const NOTCH: Effect = Effect {
    fields: &[
        Field::number("frequency", "Frequency (Hz)", (1.0, LARGEST))
            .at(60.0)
            .plain(),
        Field::number("q", "Q (higher value reduces width)", (0.1, LARGEST))
            .at(1.0)
            .plain(),
    ],
    ..Effect::immediate(
        "Notch Filter",
        "effect.notch-filter",
        "EQ and Filters",
        Process::Channel(notch),
    )
};

pub const COMMANDS: [Command; 1] = [Command::applies(&NOTCH)];

/// Removes the band around Frequency (Hz), kept below half the rate, as wide as Q gives.
fn notch(samples: &mut [f32], settings: &Json, rate: f64) {
    let frequency = number(settings, "frequency").min(rate * 0.49);
    let section = Section::notch(frequency, number(settings, "q"), rate);
    filter(&[section], samples);
}
