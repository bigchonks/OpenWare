//! What the dynamics effects, such as Compressor and Limiter, share: levels in decibels, the curve
//! that says how much a level above the threshold is turned down, and the loudest level ahead.

use std::collections::VecDeque;

/// The quietest level the effects tell apart, in dB, which silence reads as.
const FLOOR: f64 = -200.0;

/// The level in dB of a gain, such as -6.02 for 0.5.
pub fn decibels(gain: f64) -> f64 {
    if gain > 0.0 {
        (20.0 * gain.log10()).max(FLOOR)
    } else {
        FLOOR
    }
}

/// The gain of a level in dB, such as 0.5 for -6.02.
pub fn gain(decibels: f64) -> f64 {
    10_f64.powf(decibels / 20.0)
}

/// How a dynamics effect turns down the levels above its threshold.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Curve {
    /// The level in dB above which levels are turned down.
    pub threshold: f64,
    /// How much the level above the threshold is reduced, such as 4 for 4:1; infinite for a
    /// limiter, which keeps every level at the threshold.
    pub ratio: f64,
    /// The width in dB of the bend around the threshold, where the reduction eases in.
    pub knee: f64,
}

impl Curve {
    /// How much the curve changes a level in dB, in dB: 0 below the knee, and less above.
    pub fn change(&self, level: f64) -> f64 {
        let over = level - self.threshold;
        let slope = 1.0 / self.ratio - 1.0;
        let half = self.knee / 2.0;
        if over <= -half {
            0.0
        } else if over < half {
            slope * (over + half).powi(2) / (2.0 * self.knee)
        } else {
            slope * over
        }
    }
}

/// Each frame's peak across `channels`.
pub fn peaks(channels: &[Vec<f32>]) -> Vec<f64> {
    let frames = channels.first().map_or(0, Vec::len);
    let loudest = |frame: usize| {
        let sizes = channels.iter().map(|samples| samples[frame].abs());
        f64::from(sizes.fold(0.0, f32::max))
    };
    (0..frames).map(loudest).collect()
}

/// `peaks` in dB.
pub fn levels(channels: &[Vec<f32>]) -> Vec<f64> {
    peaks(channels).into_iter().map(decibels).collect()
}

/// For each of `values`, the lowest of it and the `ahead` values after it, so a change can start
/// before the value that calls for it.
pub fn lowest_ahead(values: &[f64], ahead: usize) -> Vec<f64> {
    let mut window: VecDeque<usize> = VecDeque::new();
    let mut lowest = vec![0.0; values.len()];
    for index in (0..values.len()).rev() {
        while window
            .back()
            .is_some_and(|&last| values[last] >= values[index])
        {
            window.pop_back();
        }
        window.push_back(index);
        while window.front().is_some_and(|&front| front > index + ahead) {
            window.pop_front();
        }
        lowest[index] = window.front().map_or(0.0, |&front| values[front]);
    }
    lowest
}

/// The share of the way a smoothed value moves towards its target each frame, so it gets about
/// two thirds of the way there in `milliseconds` at `rate` frames a second; 1 for no time at all.
pub fn step(milliseconds: f64, rate: f64) -> f64 {
    let frames = milliseconds / 1000.0 * rate;
    if frames > 0.0 {
        1.0 - (-1.0 / frames).exp()
    } else {
        1.0
    }
}

/// Changes the level of each frame of `channels` by `changes`, in dB, plus `make_up`.
pub fn apply(channels: &mut [Vec<f32>], changes: &[f64], make_up: f64) {
    let gains: Vec<f64> = changes
        .iter()
        .map(|change| gain(change + make_up))
        .collect();
    scale(channels, &gains);
}

/// Multiplies each frame by its gain.
pub fn scale(channels: &mut [Vec<f32>], gains: &[f64]) {
    for samples in channels {
        let pairs = samples.iter_mut().zip(gains);
        pairs.for_each(|(sample, gain)| *sample = (f64::from(*sample) * gain) as f32);
    }
}

/// How many frames last `milliseconds` at `rate` frames a second, to the nearest.
pub fn frames(milliseconds: f64, rate: f64) -> usize {
    (milliseconds / 1000.0 * rate).round() as usize
}
