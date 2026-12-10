//! Noise, which generates white, pink or brownian noise peaking at a level (audio.noise).

#[cfg(test)]
mod tests;

use crate::model::generator::{AMPLITUDE, Command, DURATION, Effect, Field, Json, at_peak, number};
use crate::shared::random::Random;

/// Noise, in the Generate menu; its dialog generates it.
pub const NOISE: Effect = Effect::generator(
    "Noise",
    "generate.noise",
    &[
        Field::choice(
            "noiseType",
            "Noise type",
            &[
                ("White", "white"),
                ("Pink", "pink"),
                ("Brownian", "brownian"),
            ],
        ),
        AMPLITUDE,
        DURATION,
    ],
    noise,
);

pub const COMMANDS: [Command; 1] = [Command::applies(&NOISE)];

/// The one-pole filters whose outputs, with a share of the white noise itself, make it pink: each
/// filter's pole and the share of white it takes, after Paul Kellet's economy filter.
const PINK: [(f64, f64); 3] = [
    (0.99765, 0.099_046),
    (0.963, 0.296_516_4),
    (0.57, 1.052_691_3),
];

/// The share of the white noise itself in pink noise.
const PINK_WHITE: f64 = 0.1848;

/// How much of each white sample brown noise adds before it leaks back towards 0.
const BROWN_STEP: f64 = 0.02;

/// What turns white noise into another colour: the filters' outputs so far.
#[derive(Default)]
struct Colour {
    pink: [f64; 3],
    brown: f64,
}

impl Colour {
    /// The next sample of the noise `kind` names, from the next sample of white noise.
    fn next(&mut self, kind: &str, white: f64) -> f64 {
        match kind {
            "pink" => {
                let filters = self.pink.iter_mut().zip(PINK);
                let each = filters.map(|(out, (pole, share))| {
                    *out = pole * *out + share * white;
                    *out
                });
                PINK_WHITE * white + each.sum::<f64>()
            }
            "brownian" => {
                self.brown = (self.brown + BROWN_STEP * white) / (1.0 + BROWN_STEP);
                self.brown
            }
            _ => white,
        }
    }
}

/// `frames` samples of the noise the settings describe, scaled so their peak is its Amplitude.
fn noise(settings: &Json, frames: usize, _: f64) -> Vec<f32> {
    let kind = settings.get("noiseType").and_then(Json::as_str);
    let (mut random, mut colour) = (Random::seeded(), Colour::default());
    let mut next = || colour.next(kind.unwrap_or_default(), random.signed());
    let samples: Vec<f64> = (0..frames).map(|_| next()).collect();
    at_peak(&samples, number(settings, AMPLITUDE.arg))
}
