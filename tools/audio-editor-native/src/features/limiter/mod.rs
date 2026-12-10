//! Limiter, which keeps the selected audio's peaks at or below a ceiling and raises the result to
//! a target (audio.limiter).

mod distortion;
mod modulation;
#[cfg(test)]
mod tests;
mod vocoder;

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::session::Command;
use crate::shared::dynamics::{Curve, apply, frames, levels, lowest_ahead, step};
use crate::shared::json::Json;

/// Limiter, in Effect > Volume and Compression; its dialog applies it.
pub const LIMITER: Effect = Effect {
    fields: &[
        Field::number("threshold", "Threshold (dB)", (-30.0, 0.0)).at(-5.0),
        Field::number("makeUpTarget", "Make-up target (dB)", (-30.0, 0.0)).at(-1.0),
        Field::number("kneeWidth", "Knee width (dB)", (0.0, 10.0)).at(2.0),
        Field::number("lookahead", "Lookahead (ms)", (0.0, 50.0)).at(1.0),
        Field::number("release", "Release (ms)", (0.0, 1000.0)).at(20.0),
    ],
    ..Effect::immediate(
        "Limiter",
        "effect.limiter",
        "Volume and Compression",
        Process::Channels(limit),
    )
};

pub const COMMANDS: [Command; 6] = [
    Command::applies(&LIMITER),
    Command::applies(&distortion::DISTORTION),
    Command::applies(&modulation::PHASER),
    Command::applies(&modulation::TREMOLO),
    Command::applies(&modulation::WAHWAH),
    Command::applies(&vocoder::VOCODER),
];

/// Turns down each frame of `channels` so no peak passes Threshold: the reduction a peak needs
/// starts Lookahead before it, at once, and eases off over Release. Then raises every frame by as
/// much as Make-up target lies above Threshold, so the limited peaks reach it.
fn limit(channels: &mut [Vec<f32>], settings: &Json, rate: f64) {
    let threshold = number(settings, "threshold");
    let curve = Curve {
        threshold,
        ratio: f64::INFINITY,
        knee: number(settings, "kneeWidth"),
    };
    let needed: Vec<f64> = levels(channels)
        .into_iter()
        .map(|level| curve.change(level))
        .collect();
    let ahead = frames(number(settings, "lookahead"), rate);
    let release = step(number(settings, "release"), rate);
    let mut state = 0.0;
    let changes: Vec<f64> = lowest_ahead(&needed, ahead)
        .into_iter()
        .map(|wanted| {
            state = if wanted < state {
                wanted
            } else {
                state + release * (wanted - state)
            };
            state
        })
        .collect();
    let make_up = number(settings, "makeUpTarget") - threshold;
    apply(channels, &changes, make_up);
}
