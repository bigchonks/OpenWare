//! Dither: the noise added to samples as they are rounded to fewer bits, as the dither settings of
//! Preferences choose, so that the rounding error does not follow the signal. Shaped dither feeds
//! the error back through a filter that moves its noise to high frequencies.

use crate::shared::random::Random;

/// The filter of shaped dither, applied to the last errors, the latest first.
const SHAPED: [f32; 5] = [2.033, -2.165, 1.959, -1.590, 0.6149];

/// `audio`, one list per channel, rounded to steps of `bits`-bit samples with `kind` dither: none,
/// rectangle, triangle or shaped. Without `bits` it stays as it is, and so does a sample already on
/// a step, such as silence, which loses no bits.
pub fn dithered(audio: &[Vec<f32>], bits: Option<u16>, kind: &str) -> Vec<Vec<f32>> {
    let mut audio = audio.to_vec();
    let Some(bits) = bits.filter(|_| kind != "none") else {
        return audio;
    };
    let steps = (1u32 << (bits - 1)) as f32;
    let mut random = Random::seeded();
    for channel in &mut audio {
        dither_channel(channel, (steps, kind), &mut random);
    }
    audio
}

/// Rounds `samples` to steps of 1 / `steps` with `kind` dither, drawing its noise from `random`.
fn dither_channel(samples: &mut [f32], (steps, kind): (f32, &str), random: &mut Random) {
    let mut errors = [0.0; SHAPED.len()];
    let shaped = kind == "shaped";
    for sample in samples.iter_mut() {
        let wanted = *sample * steps;
        if wanted.fract() == 0.0 {
            continue;
        }
        let feedback: f32 = errors
            .iter()
            .zip(SHAPED)
            .map(|(error, weight)| error * weight)
            .sum();
        let wanted = if shaped { wanted + feedback } else { wanted };
        let rounded = (wanted + noise(kind, random)).round();
        errors.rotate_right(1);
        errors[0] = wanted - rounded;
        *sample = rounded / steps;
    }
}

/// The noise of `kind` dither, in steps: up to half a step either way for rectangle, and up to a
/// step, most often near none, for triangle and shaped.
fn noise(kind: &str, random: &mut Random) -> f32 {
    let mut half = || random.signed() as f32 / 2.0;
    match kind {
        "rectangle" => half(),
        _ => half() + half(),
    }
}
