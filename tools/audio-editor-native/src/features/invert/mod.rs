//! Invert, which negates every sample of the selected audio (audio.invert).

#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Part, Process};
use crate::model::session::Command;
use crate::shared::json::Json;

/// Invert, in Effect > Special; its menu item applies it at once, with no dialog.
pub const INVERT: Effect = Effect::immediate(
    "Invert",
    "effect.invert",
    "Special",
    Process::Samples(invert),
);

pub const COMMANDS: [Command; 1] = [Command::applies(&INVERT)];

/// Turns each sample upside down, so the waveform mirrors across the centre line.
fn invert(samples: &mut [f32], _: &Json, _: Part) {
    samples.iter_mut().for_each(|sample| *sample = -*sample);
}
