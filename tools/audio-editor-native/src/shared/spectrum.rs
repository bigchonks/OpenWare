//! Frequency Analysis spectra.

use realfft::{ComplexToReal, RealFftPlanner, RealToComplex, num_complex::Complex};
use std::f64::consts::TAU;

/// Silence reads -200 dB, not -inf.
const FLOOR: f64 = 1e-20;

/// (Hz, level) over half-overlapping windows, zero-padded if short.
pub fn analyse(
    audio: &[f32],
    rate: f64,
    (algorithm, size, function): (usize, usize, usize),
) -> Vec<(f64, f64)> {
    let window: Vec<f64> = (0..size)
        .map(|i| window_shape(function, i as f64 / size as f64))
        .collect();
    let mut planner = RealFftPlanner::<f64>::new();
    let plans = (
        planner.plan_fft_forward(size),
        planner.plan_fft_inverse(size),
    );
    let starts = (0..=audio.len().saturating_sub(size)).step_by(size / 2);
    let windows = starts.clone().count() as f64;
    let mut sums = vec![0.0; size / 2];
    for start in starts {
        let sample = |i: usize| audio.get(start + i).map_or(0.0, |&s| f64::from(s));
        let frame = window.iter().enumerate().map(|(i, w)| w * sample(i));
        let values = transformed(algorithm, frame.collect(), (&*plans.0, &*plans.1));
        sums.iter_mut().zip(values).for_each(|(sum, x)| *sum += x);
    }
    let average = sums.into_iter().map(|sum| sum / windows);
    match algorithm {
        0 => levels(average, &window, rate),
        algorithm => by_lag(average.collect(), algorithm == 3, rate),
    }
}

/// Bin powers for Spectrum, else inverse of `lags`.
fn transformed(
    algorithm: usize,
    mut frame: Vec<f64>,
    (forward, inverse): (&dyn RealToComplex<f64>, &dyn ComplexToReal<f64>),
) -> Vec<f64> {
    let mut bins = forward.make_output_vec();
    let _ = forward.process(&mut frame, &mut bins);
    if algorithm == 0 {
        return bins.iter().map(Complex::norm_sqr).collect();
    }
    let mut lagged = lags(algorithm, &bins, frame.len());
    let _ = inverse.process(&mut lagged, &mut frame);
    frame
}

/// Power's sqrt, cbrt (Cuberoot/Enhanced) or log (Cepstrum).
fn lags(algorithm: usize, bins: &[Complex<f64>], size: usize) -> Vec<Complex<f64>> {
    let floor = FLOOR * (size * size) as f64;
    let value = |power: f64| match algorithm {
        1 => power.sqrt(),
        2 | 3 => power.cbrt(),
        _ => power.max(floor).ln() / size as f64,
    };
    bins.iter().map(|x| value(x.norm_sqr()).into()).collect()
}

/// dB (full sine = 0 dB in any window), skipping 0 Hz.
fn levels(power: impl Iterator<Item = f64>, window: &[f64], rate: f64) -> Vec<(f64, f64)> {
    let scale = 4.0 / window.iter().sum::<f64>().powi(2);
    let size = window.len() as f64;
    let points = power.enumerate().skip(1);
    let level = |x: f64| 10.0 * (x * scale).max(FLOOR).log10();
    points
        .map(|(i, x)| (i as f64 * rate / size, level(x)))
        .collect()
}

/// By 1/lag Hz, lowest first; Enhanced prunes twice-lag peaks.
fn by_lag(mut values: Vec<f64>, enhanced: bool, rate: f64) -> Vec<(f64, f64)> {
    if enhanced {
        values.iter_mut().for_each(|value| *value = value.max(0.0));
        let clipped = values.clone();
        let doubled = |i: usize| (clipped[i / 2] + clipped[i.div_ceil(2)]) / 2.0;
        let pruned = (0..values.len()).map(|i| (values[i] - doubled(i)).max(0.0));
        values = pruned.collect();
    }
    let points = values.into_iter().enumerate().skip(1).rev();
    points.map(|(lag, x)| (rate / lag as f64, x)).collect()
}

/// The window function at `function` among Frequency Analysis's, which Spectrogram Settings'
/// window types share, at `x` from 0 to 1 across the window.
pub fn window_shape(function: usize, x: f64) -> f64 {
    let cosine = |times: f64| (TAU * times * x).cos();
    let gaussian = |a: f64| (-2.0 * a * a * (x - 0.5).powi(2)).exp();
    match function {
        1 => 1.0 - (2.0 * x - 1.0).abs(),
        2 => 0.54 - 0.46 * cosine(1.0),
        3 => 0.5 - 0.5 * cosine(1.0),
        4 => 0.42 - 0.5 * cosine(1.0) + 0.08 * cosine(2.0),
        5 => 0.35875 - 0.48829 * cosine(1.0) + 0.14128 * cosine(2.0) - 0.01168 * cosine(3.0),
        6 => 4.0 * x * (1.0 - x),
        7 => gaussian(2.5),
        8 => gaussian(3.5),
        9 => gaussian(4.5),
        _ => 1.0,
    }
}
