//! Echo, which adds repeating echoes inside the selection, keeping its length (audio.echo).

mod delay_reverb;
#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::session::Command;
use crate::shared::json::Json;

/// The longest setting the spinbuttons take: the largest single-precision number.
const LARGEST: f64 = f32::MAX as f64;

/// Echo, in Effect > Delay and Reverb; its dialog applies it.
pub const ECHO: Effect = Effect {
    fields: &[
        Field::number("delayTime", "Delay time (seconds)", (0.001, LARGEST))
            .at(1.0)
            .plain(),
        Field::number("decayFactor", "Decay factor", (0.0, LARGEST))
            .at(0.5)
            .plain(),
    ],
    ..Effect::immediate(
        "Echo",
        "effect.echo",
        "Delay and Reverb",
        Process::Channel(echo),
    )
};

pub const COMMANDS: [Command; 3] = [
    Command::applies(&ECHO),
    Command::applies(&delay_reverb::DELAY),
    Command::applies(&delay_reverb::REVERB),
];

/// Adds to each sample the sound Delay time (seconds) before it, echoes included, times Decay
/// factor, so each echo is the one before times the factor; the echoes end with the selection.
fn echo(samples: &mut [f32], settings: &Json, rate: f64) {
    let delay = ((number(settings, "delayTime") * rate) as usize).max(1);
    let decay = number(settings, "decayFactor") as f32;
    for frame in delay..samples.len() {
        samples[frame] += samples[frame - delay] * decay;
    }
}
