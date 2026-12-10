//! Compressor, which turns down the selected audio above a threshold to narrow its dynamic range
//! (audio.compressor).

mod auto_duck;
mod legacy_dynamics;
#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::session::Command;
use crate::shared::dynamics::{self, Curve};
use crate::shared::json::Json;

/// Compressor, in Effect > Volume and Compression; its dialog applies it.
pub const COMPRESSOR: Effect = Effect {
    fields: &[
        Field::number("threshold", "Threshold (dB)", (-60.0, 0.0)).at(-10.0),
        Field::number("makeUpGain", "Make-up gain (dB)", (-30.0, 30.0)),
        Field::number("kneeWidth", "Knee width (dB)", (0.0, 30.0)).at(5.0),
        Field::number("ratio", "Ratio", (1.0, 100.0)).at(10.0),
        Field::number("lookahead", "Lookahead (ms)", (0.0, 1000.0)).at(1.0),
        Field::number("attack", "Attack (ms)", (0.0, 200.0)).at(30.0),
        Field::number("release", "Release (ms)", (0.0, 1000.0)).at(150.0),
    ],
    ..Effect::immediate(
        "Compressor",
        "effect.compressor",
        "Volume and Compression",
        Process::Channels(compress),
    )
};

pub const COMMANDS: [Command; 4] = [
    Command::applies(&COMPRESSOR),
    Command::applies(&legacy_dynamics::LEGACY_COMPRESSOR),
    Command::applies(&legacy_dynamics::LEGACY_LIMITER),
    Command::applies(&auto_duck::AUTO_DUCK),
];

/// Turns down each frame of `channels` by what the curve asks of its loudest channel's level,
/// easing into a stronger reduction over Attack and out of it over Release, starting Lookahead
/// before the level calls for it; then adds Make-up gain.
fn compress(channels: &mut [Vec<f32>], settings: &Json, rate: f64) {
    let curve = Curve {
        threshold: number(settings, "threshold"),
        ratio: number(settings, "ratio"),
        knee: number(settings, "kneeWidth"),
    };
    let attack = dynamics::step(number(settings, "attack"), rate);
    let release = dynamics::step(number(settings, "release"), rate);
    let mut state = 0.0;
    let changes: Vec<f64> = dynamics::levels(channels)
        .into_iter()
        .map(|level| {
            let wanted = curve.change(level);
            let share = if wanted < state { attack } else { release };
            state += share * (wanted - state);
            state
        })
        .collect();
    let ahead = dynamics::frames(number(settings, "lookahead"), rate);
    let changes = dynamics::lowest_ahead(&changes, ahead);
    dynamics::apply(channels, &changes, number(settings, "makeUpGain"));
}
