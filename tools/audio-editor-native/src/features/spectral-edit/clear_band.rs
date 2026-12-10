//! Spectral Delete's removal of a band of frequencies: a short-time Fourier transform of the audio
//! whose bins in the band are cleared before the windows are added back together.

use realfft::RealFftPlanner;
use realfft::num_complex::Complex;
use std::f64::consts::PI;
use std::ops::RangeInclusive;

/// The length of each window in samples.
const SIZE: usize = 4096;

/// How far each window starts after the last: a quarter of its length.
const HOP: usize = SIZE / 4;

/// What the windows add up to where they overlap: each sample passes through the window twice,
/// and the squares of four overlapping sine windows sum to 2.
const OVERLAP_GAIN: f64 = 2.0;

/// Removes the frequencies from `low` to `high` Hz from `samples` at `rate`: from 0 Hz where no
/// low edge is given, and up to half the rate where no high edge is.
pub fn clear_band(samples: &mut [f32], (low, high): (Option<f64>, Option<f64>), rate: f64) {
    let bins = band_bins((low, high), rate);
    if bins.is_empty() {
        return;
    }
    let window: Vec<f64> = (0..SIZE)
        .map(|at| (PI * at as f64 / SIZE as f64).sin())
        .collect();
    let mut padded = vec![0.0; SIZE];
    padded.extend(samples.iter().map(|sample| f64::from(*sample)));
    padded.resize(padded.len() + SIZE, 0.0);
    let added = overlap_add(&padded, &window, bins);
    for (sample, sum) in samples.iter_mut().zip(&added[SIZE..]) {
        *sample = (sum / OVERLAP_GAIN) as f32;
    }
}

/// The bins of a window that lie from `low` to `high` Hz at `rate`.
fn band_bins((low, high): (Option<f64>, Option<f64>), rate: f64) -> RangeInclusive<usize> {
    let spacing = rate / SIZE as f64;
    let first = low.map_or(0.0, |hz| (hz / spacing).ceil());
    let last = high.map_or(SIZE as f64 / 2.0, |hz| (hz / spacing).floor());
    let last = last.min(SIZE as f64 / 2.0);
    first as usize..=last as usize
}

/// Each window of `padded`, shaped by `window`, with its `bins` cleared, shaped again and added
/// where it came from.
fn overlap_add(padded: &[f64], window: &[f64], bins: RangeInclusive<usize>) -> Vec<f64> {
    let mut planner = RealFftPlanner::<f64>::new();
    let (forward, inverse) = (
        planner.plan_fft_forward(SIZE),
        planner.plan_fft_inverse(SIZE),
    );
    let mut spectrum = forward.make_output_vec();
    let mut added = vec![0.0; padded.len()];
    for start in (0..=padded.len() - SIZE).step_by(HOP) {
        let mut frame: Vec<f64> = padded[start..start + SIZE]
            .iter()
            .zip(window)
            .map(|(sample, shape)| sample * shape)
            .collect();
        let _ = forward.process(&mut frame, &mut spectrum);
        spectrum[bins.clone()].fill(Complex::new(0.0, 0.0));
        let _ = inverse.process(&mut spectrum, &mut frame);
        let shaped = frame
            .iter()
            .zip(window)
            .map(|(sample, shape)| sample * shape / SIZE as f64);
        for (sum, sample) in added[start..start + SIZE].iter_mut().zip(shaped) {
            *sum += sample;
        }
    }
    added
}
