//! Risset Drum, which generates inharmonic partials and a band of noise falling away over Decay,
//! which sets its Duration (audio.risset-drum).

#[cfg(test)]
mod tests;

use crate::model::generator::{Command, DURATION, Effect, Field, Json, at_peak, number, set};
use crate::shared::random::Random;
use std::f64::consts::{LN_10, PI, TAU};

/// Risset Drum, in the Generate menu; its dialog generates it.
pub const RISSET_DRUM: Effect = Effect {
    opening: |_, settings| follow_decay(settings),
    follow: |_, settings, arg| {
        if arg != DURATION.arg {
            follow_decay(settings);
        }
    },
    ..Effect::generator(
        "Risset Drum",
        "generate.risset-drum",
        &[
            Field::number("frequency", "Frequency (Hz)", (50.0, 2000.0)).at(100.0),
            Field::number("decay", "Decay (seconds)", (0.1, 60.0)).at(2.0),
            Field::number(
                "centerFrequencyOfNoise",
                "Center frequency of noise (Hz)",
                (100.0, 5000.0),
            )
            .at(500.0)
            .plain(),
            Field::number(
                "widthOfNoiseBand",
                "Width of noise band (Hz)",
                (10.0, 1000.0),
            )
            .at(400.0)
            .plain(),
            Field::number(
                "amountOfNoiseInMix",
                "Amount of noise in mix (percent)",
                (0.0, 100.0),
            )
            .at(25.0),
            Field::number("amplitude", "Amplitude (0 - 1)", (0.0, 1.0)).at(0.8),
            DURATION,
        ],
        drum,
    )
};

pub const COMMANDS: [Command; 1] = [Command::applies(&RISSET_DRUM)];

/// The drum's inharmonic partials: each one's frequency as a multiple of Frequency, and its level.
const PARTIALS: [(f64, f64); 4] = [(1.0, 1.0), (1.6, 0.5), (2.2, 0.25), (2.3, 0.25)];

/// How far the drum falls by the end of Decay, in nepers: to a thousandth.
const FALL: f64 = 3.0 * LN_10;

/// Sets Duration to Decay, as the drum lasts as long.
fn follow_decay(settings: &mut Json) {
    set(
        settings,
        DURATION.arg,
        Json::Number(number(settings, "decay")),
    );
}

/// A band of white noise: through a one-pole low-pass half the band's width, brought back to its
/// level and moved up to the band's centre.
struct Band {
    random: Random,
    /// The low-pass filter's share of each new sample, and its output so far.
    smoothing: f64,
    low: f64,
    /// What brings the filtered noise back to its level.
    gain: f64,
    centre: f64,
}

impl Band {
    fn new(settings: &Json, rate: f64) -> Band {
        let smoothing = 1.0 - (-PI * number(settings, "widthOfNoiseBand") / rate).exp();
        Band {
            random: Random::seeded(),
            smoothing,
            low: 0.0,
            gain: ((2.0 - smoothing) / smoothing).sqrt(),
            centre: number(settings, "centerFrequencyOfNoise"),
        }
    }

    /// The band's sample at `time`.
    fn next(&mut self, time: f64) -> f64 {
        self.low += self.smoothing * (self.random.signed() - self.low);
        self.gain * self.low * (TAU * self.centre * time).sin()
    }
}

/// `frames` samples at `rate` of the drum the settings describe, peaking at Amplitude.
fn drum(settings: &Json, frames: usize, rate: f64) -> Vec<f32> {
    let frequency = number(settings, "frequency");
    let share = number(settings, "amountOfNoiseInMix") / 100.0;
    let mut band = Band::new(settings, rate);
    let partial =
        |time: f64, (ratio, level): (f64, f64)| level * (TAU * frequency * ratio * time).sin();
    let sample = |frame: usize| {
        let time = frame as f64 / rate;
        let tone: f64 = PARTIALS.iter().map(|each| partial(time, *each)).sum();
        let fall = (-FALL * frame as f64 / frames as f64).exp();
        fall * ((1.0 - share) * tone + share * band.next(time))
    };
    let drum: Vec<f64> = (0..frames).map(sample).collect();
    at_peak(&drum, number(settings, "amplitude"))
}
