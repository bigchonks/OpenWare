//! Graphic EQ (audio.graphic-eq), FIR Filter Curve EQ (audio.filter-curve).

use crate::model::effect::{Effect, Field, Kind, Process};
use crate::shared::filter::{Section, curve_gain, curve_points, curve_setting, filter};
use crate::shared::json::Json;
use realfft::{RealFftPlanner, num_complex::Complex64};
use std::f64::consts::TAU;

/// Band Hz: labels and keys.
pub(super) const BANDS: [&str; 31] = [
    "20", "25", "31", "40", "50", "63", "80", "100", "125", "160", "200", "250", "315", "400",
    "500", "630", "800", "1000", "1250", "1600", "2000", "2500", "3150", "4000", "5000", "6300",
    "8000", "10000", "12500", "16000", "20000",
];

/// Third-octave Q.
const THIRD_OCTAVE: f64 = 4.318;

pub(super) const GRAPHIC_EQ: Effect = Effect {
    fields: &[Field {
        kind: Kind::Bands(&BANDS, (-20.0, 20.0)),
        ..Field::switch("bands", "Bands")
    }],
    ..Effect::immediate(
        "Graphic EQ",
        "effect.graphic-eq",
        super::GROUP,
        Process::Channel(equalize),
    )
};

/// Skips 0 dB and near-Nyquist bands.
fn equalize(samples: &mut [f32], settings: &Json, rate: f64) {
    let gains = settings.get("bands");
    let peak = |band: &&str| {
        let frequency: f64 = band.parse().ok().filter(|x| *x < rate * 0.49)?;
        let gain = gains?.get(band)?.as_f64().filter(|gain| *gain != 0.0)?;
        Some(Section::peak(frequency, THIRD_OCTAVE, gain, rate))
    };
    let sections: Vec<_> = BANDS.iter().filter_map(peak).collect();
    filter(&sections, samples);
}

/// Odd: a whole TAPS / 2 delay.
const TAPS: usize = 8191;
/// Overlap-add FFT size.
const SIZE: usize = 16384;

/// Presets: name, (Hz, dB) points.
pub(super) const PRESETS: [(&str, &[(f64, f64)]); 5] = [
    ("Bass Boost", &[(100.0, 9.0), (500.0, 0.0)]),
    ("Bass Cut", &[(100.0, -18.0), (500.0, 0.0)]),
    (
        "Telephone",
        &[
            (200.0, -40.0),
            (300.0, -3.0),
            (400.0, 0.0),
            (3000.0, 0.0),
            (3400.0, -3.0),
            (4500.0, -40.0),
        ],
    ),
    ("Treble Boost", &[(2000.0, 0.0), (10_000.0, 9.0)]),
    ("Treble Cut", &[(2000.0, 0.0), (10_000.0, -18.0)]),
];

pub(super) const FILTER_CURVE: Effect = Effect {
    fields: &[
        Field {
            kind: Kind::Curve,
            ..Field::switch("points", "Filter curve")
        },
        Field::number("top", "+ dB", (0.0, 60.0)).at(30.0),
        Field::number("bottom", "- dB", (-120.0, -10.0)).at(-100.0),
        Field::switch("linearFrequencyScale", "Linear Frequency Scale"),
        Field::switch("showGridLines", "Show grid lines").at(1.0),
    ],
    factory: || Vec::from(PRESETS.map(|(name, points)| (name, preset(points)))),
    ..Effect::immediate(
        "Filter Curve EQ",
        "effect.filter-curve",
        super::GROUP,
        Process::Channel(equalize_curve),
    )
};

fn preset(points: &[(f64, f64)]) -> Json {
    Json::object([("points", curve_setting(points))])
}

fn equalize_curve(samples: &mut [f32], settings: &Json, rate: f64) {
    let points = curve_points(settings.get("points"));
    if points.iter().all(|(_, gain)| *gain == 0.0) {
        return;
    }
    let mut planner = RealFftPlanner::<f64>::new();
    let response = response(&points, rate, &mut planner);
    let forward = planner.plan_fft_forward(SIZE);
    let inverse = planner.plan_fft_inverse(SIZE);
    let block = SIZE - TAPS + 1;
    let mut output = vec![0.0; samples.len() + TAPS];
    for (start, piece) in (0..).step_by(block).zip(samples.chunks(block)) {
        let mut frame: Vec<f64> = piece.iter().map(|x| f64::from(*x)).collect();
        frame.resize(SIZE, 0.0);
        let mut spectrum = forward.make_output_vec();
        let _ = forward.process(&mut frame, &mut spectrum);
        let shaped = spectrum.iter_mut().zip(&response);
        shaped.for_each(|(bin, gain)| *bin *= gain);
        let _ = inverse.process(&mut spectrum, &mut frame);
        let heard = output[start..].iter_mut().zip(&frame);
        heard.for_each(|(out, x)| *out += x / SIZE as f64);
    }
    let delayed = samples.iter_mut().zip(&output[TAPS / 2..]);
    delayed.for_each(|(sample, x)| *sample = *x as f32);
}

/// Spectrum of the curve's Hann-windowed taps.
fn response(points: &[(f64, f64)], rate: f64, planner: &mut RealFftPlanner<f64>) -> Vec<Complex64> {
    let bin = rate / SIZE as f64;
    let gain = |i: usize| 10f64.powf(curve_gain(points, i as f64 * bin) / 20.0);
    let mut gains: Vec<Complex64> = (0..=SIZE / 2).map(|i| gain(i).into()).collect();
    let mut impulse = vec![0.0; SIZE];
    let _ = planner
        .plan_fft_inverse(SIZE)
        .process(&mut gains, &mut impulse);
    let mut taps = vec![0.0; SIZE];
    for (index, tap) in taps.iter_mut().take(TAPS).enumerate() {
        let window = 0.5 - 0.5 * (TAU * index as f64 / (TAPS - 1) as f64).cos();
        *tap = impulse[(index + SIZE - TAPS / 2) % SIZE] * window / SIZE as f64;
    }
    let forward = planner.plan_fft_forward(SIZE);
    let mut spectrum = forward.make_output_vec();
    let _ = forward.process(&mut taps, &mut spectrum);
    spectrum
}
