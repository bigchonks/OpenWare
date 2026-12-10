//! Pluck, which generates a plucked string note by Karplus-Strong synthesis: a string plucked in
//! its middle rings through a delay line that averages and damps it (audio.pluck).

#[cfg(test)]
mod tests;

use crate::model::generator::{Command, DURATION, Effect, Field, Json, number};
use crate::shared::wave::pitch_frequency;

/// Pluck, in the Generate menu; its dialog generates it.
pub const PLUCK: Effect = Effect::generator(
    "Pluck",
    "generate.pluck",
    &[
        Field::number("pluckMidiPitch", "Pluck MIDI pitch", (1.0, 120.0))
            .at(60.0)
            .whole(),
        Field::choice(
            "fadeOutType",
            "Fade-out type",
            &[("Abrupt", "abrupt"), ("Gradual", "gradual")],
        ),
        DURATION,
    ],
    pluck,
);

pub const COMMANDS: [Command; 1] = [Command::applies(&PLUCK)];

/// The note's peak level.
const LEVEL: f64 = 0.8;

/// `frames` samples at `rate` of the note the settings describe: by its end it has fallen to 3 %
/// of its level, cut off while still sounding, or with a Gradual fade-out to a thousandth.
fn pluck(settings: &Json, frames: usize, rate: f64) -> Vec<f32> {
    let frequency = pitch_frequency(number(settings, "pluckMidiPitch"));
    // Averaging each sample with the next shortens the loop by half a sample.
    let period = ((rate / frequency + 0.5).round() as usize).max(2);
    let shape = |at: usize| 1.0 - (4.0 * at as f64 / period as f64 - 2.0).abs();
    let mut string: Vec<f64> = (0..period).map(shape).collect();
    let gradual = settings.get("fadeOutType").and_then(Json::as_str) == Some("gradual");
    let fall: f64 = if gradual { 0.001 } else { 0.03 };
    let damping = fall.powf(1.0 / (frames as f64 / rate * frequency).max(1.0));
    let mut ring = |frame: usize| {
        let at = frame % period;
        let sample = string[at];
        string[at] = damping * (sample + string[(at + 1) % period]) / 2.0;
        (LEVEL * sample) as f32
    };
    (0..frames).map(&mut ring).collect()
}
