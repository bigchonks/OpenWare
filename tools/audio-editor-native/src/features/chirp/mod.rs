//! Chirp, which generates a tone sweeping from one frequency and level to another
//! (audio.chirp).

#[cfg(test)]
mod tests;

use crate::model::generator::{Command, DURATION, Effect, Field, Json, number};
use crate::shared::wave::{WAVEFORM, chosen, oscillate};

/// Chirp, in the Generate menu; its dialog generates it.
pub const CHIRP: Effect = Effect::generator(
    "Chirp",
    "generate.chirp",
    &[
        WAVEFORM,
        Field::number("frequencyStart", "Frequency (Hz) start", (1.0, 22_050.0))
            .at(440.0)
            .plain(),
        Field::number("frequencyEnd", "Frequency (Hz) end", (1.0, 22_050.0))
            .at(1320.0)
            .plain(),
        Field::number("amplitudeStart", "Amplitude (0-1) start", (0.0, 1.0))
            .at(0.8)
            .plain(),
        Field::number("amplitudeEnd", "Amplitude (0-1) end", (0.0, 1.0))
            .at(0.1)
            .plain(),
        Field::choice(
            "interpolation",
            "Interpolation",
            &[("Linear", "linear"), ("Logarithmic", "logarithmic")],
        ),
        DURATION,
    ],
    chirp,
);

pub const COMMANDS: [Command; 1] = [Command::applies(&CHIRP)];

/// `frames` samples at `rate` of the sweep the settings describe.
fn chirp(settings: &Json, frames: usize, rate: f64) -> Vec<f32> {
    let logarithmic = settings.get("interpolation").and_then(Json::as_str) == Some("logarithmic");
    let ends = |start: &str, end: &str| (number(settings, start), number(settings, end));
    let frequency = ends("frequencyStart", "frequencyEnd");
    let amplitude = ends("amplitudeStart", "amplitudeEnd");
    let sweep = |at| {
        let between = |ends| between(ends, at, logarithmic);
        (between(frequency), between(amplitude))
    };
    oscillate(chosen(settings), frames, rate, sweep)
}

/// The value `at` of the way from the first of `ends` to the second, from 0 to 1: in a straight
/// line, or by equal ratios when `logarithmic` and both are above 0.
fn between((from, to): (f64, f64), at: f64, logarithmic: bool) -> f64 {
    if logarithmic && from > 0.0 && to > 0.0 {
        from * (to / from).powf(at)
    } else {
        from + (to - from) * at
    }
}
