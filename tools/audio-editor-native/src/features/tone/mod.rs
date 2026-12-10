//! The Generate menu and generator dialogs, starting with Tone, which generates a steady tone of a
//! waveform, frequency and peak level (audio.tone).

#[cfg(test)]
mod tests;

use crate::model::generator::{AMPLITUDE, Command, DURATION, Effect, Field, Json, number};
use crate::shared::wave::{WAVEFORM, chosen, oscillate};

/// Tone, in the Generate menu; its dialog generates it.
pub const TONE: Effect = Effect::generator(
    "Tone",
    "generate.tone",
    &[
        WAVEFORM,
        Field::number("frequency", "Frequency (Hz)", (1.0, 22_050.0))
            .at(440.0)
            .plain(),
        AMPLITUDE,
        DURATION,
    ],
    tone,
);

pub const COMMANDS: [Command; 1] = [Command::applies(&TONE)];

/// `frames` samples at `rate` of the tone the settings describe.
fn tone(settings: &Json, frames: usize, rate: f64) -> Vec<f32> {
    let frequency = number(settings, "frequency");
    let amplitude = number(settings, AMPLITUDE.arg);
    let steady = |_| (frequency, amplitude);
    oscillate(chosen(settings), frames, rate, steady)
}
