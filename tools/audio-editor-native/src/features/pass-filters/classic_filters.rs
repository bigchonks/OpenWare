//! Butterworth/Chebyshev low/highpass (audio.classic-filters).

use super::below_half_rate;
use crate::model::effect::{Effect, Field, Process, number};
use crate::shared::{filter::Section, filter::filter, json::Json};
use std::f64::consts::PI;

/// (re, im).
type Complex = (f64, f64);

const ORDERS: [(&str, &str); 10] = [
    ("1", "1"),
    ("2", "2"),
    ("3", "3"),
    ("4", "4"),
    ("5", "5"),
    ("6", "6"),
    ("7", "7"),
    ("8", "8"),
    ("9", "9"),
    ("10", "10"),
];

const FIELDS: [Field; 6] = [
    Field::choice(
        "filterType",
        "Filter Type",
        &[
            ("Butterworth", "butterworth"),
            ("Chebyshev Type I", "chebyshev-type-i"),
            ("Chebyshev Type II", "chebyshev-type-ii"),
        ],
    ),
    Field::choice("order", "Order", &ORDERS),
    Field::number("passbandRipple", "Passband Ripple (dB)", (0.1, 100.0))
        .at(1.0)
        .plain(),
    Field::choice(
        "subtype",
        "Subtype",
        &[("Lowpass", "lowpass"), ("Highpass", "highpass")],
    ),
    Field::number("cutoff", "Cutoff (Hz)", (1.0, f32::MAX as f64))
        .at(1000.0)
        .plain(),
    Field::number(
        "minimumStopbandAttenuation",
        "Minimum Stopband Attenuation (dB)",
        (0.1, 100.0),
    )
    .at(30.0)
    .plain(),
];

pub const CLASSIC_FILTERS: Effect = Effect {
    fields: &FIELDS,
    refuses: |project, settings| below_half_rate(project, settings, &FIELDS[4]),
    enables,
    ..Effect::immediate(
        "Classic Filters",
        "effect.classic-filters",
        "Legacy",
        Process::Channel(|samples, settings, rate| filter(&sections(settings, rate), samples)),
    )
};

/// Ripple: Chebyshev I only; stopband: II only.
fn enables(settings: &Json, arg: &str) -> bool {
    let kind = settings.get("filterType").and_then(Json::as_str);
    match arg {
        "passbandRipple" => kind == Some("chebyshev-type-i"),
        "minimumStopbandAttenuation" => kind == Some("chebyshev-type-ii"),
        _ => true,
    }
}

fn quotient((a, b): Complex, (c, d): Complex) -> Complex {
    let size = c * c + d * d;
    ((a * c + b * d) / size, (b * c - a * d) / size)
}

/// Bilinear transform (cutoff units, prewarped `k`).
fn bilinear((re, im): Complex, k: f64) -> Complex {
    quotient((1.0 + re * k, im * k), (1.0 - re * k, -im * k))
}

/// Biquad (+conjugates if `pair`), unit DC gain (Nyquist if `high`).
fn section(pole: Complex, zero: Complex, high: bool, pair: bool) -> Section {
    let polynomial = |(re, im): Complex| match pair {
        true => [1.0, -2.0 * re, re * re + im * im],
        false => [1.0, -re, 0.0],
    };
    let (b, a) = (polynomial(zero), polynomial(pole));
    let sign = if high { -1.0 } else { 1.0 };
    let at = |c: [f64; 3]| c[0] + sign * c[1] + c[2];
    let scale = at(a) / at(b);
    Section::normalized(b.map(|c| c * scale), a)
}

/// Prototype pole and finite zero, cutoff 1.
fn prototype(settings: &Json, order: usize, index: usize) -> (Complex, Option<Complex>) {
    let (sin, cos) = (PI * (2 * index + 1) as f64 / (2 * order) as f64).sin_cos();
    let kind = settings.get("filterType").and_then(Json::as_str);
    if kind == Some("butterworth") {
        return ((-sin, cos), None);
    }
    let second = kind == Some("chebyshev-type-ii");
    let db = match second {
        true => number(settings, "minimumStopbandAttenuation"),
        false => number(settings, "passbandRipple"),
    };
    let epsilon = (10f64.powf(db / 10.0) - 1.0).sqrt();
    let mu = if second { epsilon } else { 1.0 / epsilon }.asinh() / order as f64;
    let pole = (-mu.sinh() * sin, mu.cosh() * cos);
    if !second {
        return (pole, None);
    }
    let zero = (cos.abs() > 1e-9).then(|| (0.0, 1.0 / cos));
    (quotient((1.0, 0.0), pole), zero)
}

/// One per pole pair, plus first-order if odd.
pub(super) fn sections(settings: &Json, rate: f64) -> Vec<Section> {
    let order = number(settings, "order").round().max(1.0) as usize;
    let high = settings.get("subtype").and_then(Json::as_str) == Some("highpass");
    let k = (PI * number(settings, "cutoff").min(rate * 0.499) / rate).tan();
    let place = |s: Complex| bilinear(if high { quotient((1.0, 0.0), s) } else { s }, k);
    let edge = (if high { 1.0 } else { -1.0 }, 0.0);
    let section_at = |i: usize| {
        let (pole, zero) = prototype(settings, order, i);
        let zero = zero.map_or(edge, place);
        section(place(pole), zero, high, 2 * i + 1 < order)
    };
    (0..order.div_ceil(2)).map(section_at).collect()
}
