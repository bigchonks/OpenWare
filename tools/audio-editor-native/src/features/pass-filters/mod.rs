//! High-Pass Filter and Low-Pass Filter, which cut the frequencies below or above a cutoff
//! (audio.pass-filters).

mod classic_filters;
mod equalizers;
#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::{project::Project, session::Command};
use crate::shared::filter::{Pass, butterworth, filter};
use crate::shared::json::Json;

/// The submenu of the Effect menu that holds both filters.
const GROUP: &str = "EQ and Filters";

/// The settings both dialogs show: the cutoff, and how steeply the filter cuts beyond it.
const FIELDS: [Field; 2] = [
    Field::number("frequency", "Frequency (Hz)", (1.0, f32::MAX as f64))
        .at(1000.0)
        .plain(),
    Field::choice(
        "rollOff",
        "Roll-off (dB per octave)",
        &[
            ("6 dB", "6"),
            ("12 dB", "12"),
            ("24 dB", "24"),
            ("36 dB", "36"),
            ("48 dB", "48"),
        ],
    ),
];

/// High-Pass Filter, in Effect > EQ and Filters; its dialog applies it.
pub const HIGH_PASS: Effect = Effect {
    fields: &FIELDS,
    refuses: |project, settings| below_half_rate(project, settings, &FIELDS[0]),
    ..Effect::immediate(
        "High-Pass Filter",
        "effect.high-pass",
        GROUP,
        Process::Channel(|samples, settings, rate| cut(Pass::High, samples, settings, rate)),
    )
};

/// Low-Pass Filter, in Effect > EQ and Filters; its dialog applies it.
pub const LOW_PASS: Effect = Effect {
    fields: &FIELDS,
    refuses: |project, settings| below_half_rate(project, settings, &FIELDS[0]),
    ..Effect::immediate(
        "Low-Pass Filter",
        "effect.low-pass",
        GROUP,
        Process::Channel(|samples, settings, rate| cut(Pass::Low, samples, settings, rate)),
    )
};

pub const COMMANDS: [Command; 5] = [
    Command::applies(&HIGH_PASS),
    Command::applies(&LOW_PASS),
    Command::applies(&classic_filters::CLASSIC_FILTERS),
    Command::applies(&equalizers::GRAPHIC_EQ),
    Command::applies(&equalizers::FILTER_CURVE),
];

/// Why Apply is disabled: the cutoff is not below half the rate of every selected track.
fn below_half_rate(project: &Project, settings: &Json, field: &Field) -> Option<String> {
    let selected = project.tracks.iter().filter(|track| track.selected);
    let half = selected.map(|track| track.rate() / 2.0).reduce(f64::min)?;
    let label = field.label;
    (number(settings, field.arg) >= half)
        .then(|| format!("{label} must be below half the track's rate, {half} Hz."))
}

/// Runs `samples` through a Butterworth filter that passes `pass` of Frequency (Hz) and falls by
/// Roll-off beyond it: one order for each 6 dB per octave.
fn cut(pass: Pass, samples: &mut [f32], settings: &Json, rate: f64) {
    let order = (number(settings, "rollOff") / 6.0).round().max(1.0) as usize;
    filter(
        &butterworth(pass, order, number(settings, "frequency"), rate),
        samples,
    );
}
