//! Vocoder (audio.vocoder): left voice shapes right carrier.

use super::modulation::GROUP;
use crate::model::effect::{Effect, Field, Process, number};
use crate::model::project::Project;
use crate::shared::{filter::Pass, filter::Section, json::Json, random::Random};
use std::f64::consts::{FRAC_1_SQRT_2, FRAC_PI_2};

/// Lowest band Hz.
const LOWEST: f64 = 20.0;
/// LOWEST to 20 kHz.
const OCTAVES: f64 = 9.965_784_284_662_087;

pub(super) const NO_STEREO: &str = "Vocoder needs a stereo track, with the voice (the modulator) \
     in the left channel and the carrier in the right.";

const OUTPUTS: [(&str, &str); 2] = [
    ("Both Channels", "both-channels"),
    ("Right Only", "right-only"),
];

const CARRIER: &str = "amplitudeOfCarrierWave";
const NOISE: &str = "amplitudeOfWhiteNoise";
const NEEDLES: &str = "amplitudeOfRadarNeedles";

pub const VOCODER: Effect = Effect {
    fields: &[
        Field::number("distance", "Distance", (1.0, 120.0)).at(20.0),
        Field::choice("outputChoice", "Output choice", &OUTPUTS),
        Field::number(
            "numberOfVocoderBands",
            "Number of vocoder bands",
            (10.0, 240.0),
        )
        .at(40.0)
        .whole(),
        Field::number(CARRIER, "Amplitude of carrier wave (percent)", (0.0, 100.0)).at(100.0),
        Field::number(NOISE, "Amplitude of white noise (percent)", (0.0, 100.0)),
        Field::number(
            NEEDLES,
            "Amplitude of Radar Needles (percent)",
            (0.0, 100.0),
        ),
        Field::number(
            "frequencyOfRadarNeedles",
            "Frequency of Radar Needles (Hz)",
            (1.0, 100.0),
        )
        .at(30.0),
    ],
    unready: |project| (!stereo_selected(project)).then(|| NO_STEREO.into()),
    ..Effect::immediate(
        "Vocoder",
        "effect.vocoder",
        GROUP,
        Process::Channels(vocode),
    )
};

fn stereo_selected(project: &Project) -> bool {
    let mut tracks = project.tracks.iter().filter(|track| track.audio_selected());
    tracks.any(|track| track.channels == 2)
}

/// Into the right channel, or both.
fn vocode(channels: &mut [Vec<f32>], settings: &Json, rate: f64) {
    let [voice, right] = channels else {
        return;
    };
    let carrier = carrier(right, settings, rate);
    let mut vocoded = vec![0.0; voice.len()];
    for (index, (centre, q)) in bands(settings, rate).enumerate() {
        let band = Section::band(centre, q, rate);
        let level = follow(&band, voice, number(settings, "distance"), rate);
        let sign = if index.is_multiple_of(2) { 1.0 } else { -1.0 };
        let shaped = twice(&band, &carrier).zip(level);
        let shaped = shaped.map(|(sample, level)| sign * sample * level);
        vocoded.iter_mut().zip(shaped).for_each(|(to, x)| *to += x);
    }
    *right = vocoded.iter().map(|sample| *sample as f32).collect();
    if settings.get("outputChoice").and_then(Json::as_str) != Some("right-only") {
        voice.clone_from(right);
    }
}

/// Centres and Qs from LOWEST to 20 kHz, below Nyquist.
pub(super) fn bands(settings: &Json, rate: f64) -> impl Iterator<Item = (f64, f64)> {
    let count = number(settings, "numberOfVocoderBands").round().max(1.0);
    let width = OCTAVES / count;
    let q = 2f64.powf(width / 2.0) / (2f64.powf(width) - 1.0);
    let centres =
        (0..count as usize).map(move |band| LOWEST * 2f64.powf((band as f64 + 0.5) * width));
    centres
        .take_while(move |centre| *centre < rate / 2.0)
        .map(move |centre| (centre, q))
}

/// Band level, low-passed at `distance` Hz.
fn follow(band: &Section, voice: &[f32], distance: f64, rate: f64) -> Vec<f64> {
    let smooth = Section::second_order(Pass::Low, distance.min(rate / 4.0), FRAC_1_SQRT_2, rate);
    let sizes = twice(band, voice).map(f64::abs);
    let mut state = [0.0; 2];
    sizes
        .map(|x| smooth.next(x, &mut state) * FRAC_PI_2)
        .collect()
}

/// Filters twice, for 12 dB/octave sides.
fn twice(band: &Section, samples: &[f32]) -> impl Iterator<Item = f64> {
    let (mut first, mut second) = ([0.0; 2], [0.0; 2]);
    samples.iter().map(move |sample| {
        let once = band.next(f64::from(*sample), &mut first);
        band.next(once, &mut second)
    })
}

/// `right` plus noise and needles by Amplitude.
fn carrier(right: &[f32], settings: &Json, rate: f64) -> Vec<f32> {
    let share = |arg| (number(settings, arg) / 100.0) as f32;
    let (wave, noise, needles) = (share(CARRIER), share(NOISE), share(NEEDLES));
    let hz = number(settings, "frequencyOfRadarNeedles");
    let period = (rate / hz).round().max(1.0) as usize;
    let mut random = Random::seeded();
    let sample = |(frame, sample): (usize, &f32)| {
        let needle = needles * f32::from(frame.is_multiple_of(period));
        wave * sample + noise * random.signed() as f32 + needle
    };
    right.iter().enumerate().map(sample).collect()
}
