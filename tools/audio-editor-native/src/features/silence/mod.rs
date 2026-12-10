//! Silence, which generates digital silence; its dialog has only Duration (audio.silence).

#[cfg(test)]
mod tests;

use crate::model::generator::{Command, DURATION, Effect};

/// Silence, in the Generate menu; its dialog generates it.
pub const SILENCE: Effect = Effect::generator(
    "Silence",
    "generate.silence",
    &[DURATION],
    |_, frames, _| vec![0.0; frames],
);

pub const COMMANDS: [Command; 1] = [Command::applies(&SILENCE)];
