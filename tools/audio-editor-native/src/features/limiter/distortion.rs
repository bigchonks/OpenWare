//! Distortion (audio.distortion).

use crate::model::effect::{Effect, Field, Process, checked, number};
use crate::shared::{dynamics::gain, filter::Section, filter::filter, json::Json};
use std::f64::consts::TAU;

/// Levels as sample sizes, Drive as 0..1.
struct Shaping {
    threshold: f64,
    drive: f64,
    floor: f64,
    repeats: usize,
}

type Shape = fn(f64, &Shaping) -> f64;

/// Type-specific settings.
const SHAPING: [&str; 4] = ["clippingLevel", "drive", "noiseFloor", "numberOfRepeats"];

const TYPES: [(&str, &str); 11] = [
    ("Hard Clipping", "hard-clipping"),
    ("Soft Clipping", "soft-clipping"),
    ("Soft Overdrive", "soft-overdrive"),
    ("Medium Overdrive", "medium-overdrive"),
    ("Hard Overdrive", "hard-overdrive"),
    ("Cubic Curve (odd harmonics)", "cubic-curve"),
    ("Even Harmonics", "even-harmonics"),
    ("Expand and Compress", "expand-and-compress"),
    ("Leveller", "leveller"),
    ("Rectifier Distortion", "rectifier-distortion"),
    ("Hard Limiter 1413", "hard-limiter-1413"),
];

/// Per type: curve and SHAPING settings used.
const SHAPES: [(Shape, &[&str]); 11] = [
    (clipped, &["clippingLevel"]),
    (soft_clipped, &["clippingLevel"]),
    (|x, s| (x * (1.0 + 4.0 * s.drive)).tanh(), &["drive"]),
    (|x, s| (x * (1.0 + 12.0 * s.drive)).tanh(), &["drive"]),
    (
        |x, s| x.signum() * (1.0 - (-x.abs() * (1.0 + 30.0 * s.drive)).exp()),
        &["drive"],
    ),
    (
        |x, s| repeated(cubic, x * (1.0 + s.drive), s.repeats),
        &["drive", "numberOfRepeats"],
    ),
    (|x, s| (x + s.drive * x * x) / (1.0 + s.drive), &["drive"]),
    (
        |x, s| x.signum() * x.abs().powf(1.0 / (1.0 + 3.0 * s.drive)),
        &["drive"],
    ),
    (levelled, &["noiseFloor", "numberOfRepeats"]),
    (
        |x, s| {
            if x >= 0.0 {
                x
            } else {
                x * (1.0 - 2.0 * s.drive)
            }
        },
        &["drive"],
    ),
    (
        |x, s| x - (x - clipped(x, s)) * s.drive,
        &["clippingLevel", "drive"],
    ),
];

const FIELDS: [Field; 7] = [
    Field::choice("distortionType", "Distortion type", &TYPES),
    Field::switch("dcBlockingFilter", "DC blocking filter"),
    Field::number("clippingLevel", "Clipping level (dB)", (-100.0, 0.0)).at(-6.0),
    Field::number("drive", "Drive", (0.0, 100.0)).at(50.0),
    Field::number("makeUpGain", "Make-up Gain", (0.0, 100.0)).at(50.0),
    Field::number("noiseFloor", "Noise Floor (dB)", (-80.0, -20.0))
        .at(-70.0)
        .plain(),
    Field::number("numberOfRepeats", "Number of repeats", (0.0, 5.0))
        .at(1.0)
        .plain()
        .whole(),
];

pub const DISTORTION: Effect = Effect {
    fields: &FIELDS,
    enables,
    ..Effect::immediate(
        "Distortion",
        "effect.distortion",
        "Distortion and Modulation",
        Process::Channel(distort),
    )
};

fn chosen(settings: &Json) -> usize {
    let kind = settings.get("distortionType");
    kind.and_then(|x| FIELDS[0].option_index(x)).unwrap_or(0)
}

fn enables(settings: &Json, arg: &str) -> bool {
    !SHAPING.contains(&arg) || SHAPES[chosen(settings)].1.contains(&arg)
}

/// Shapes, adds Make-up Gain, DC-blocks if checked.
pub(super) fn distort(samples: &mut [f32], settings: &Json, rate: f64) {
    let shape = SHAPES[chosen(settings)].0;
    let shaping = Shaping {
        threshold: gain(number(settings, "clippingLevel")),
        drive: number(settings, "drive") / 100.0,
        floor: gain(number(settings, "noiseFloor")),
        repeats: number(settings, "numberOfRepeats") as usize,
    };
    let top = shape(1.0, &shaping).abs();
    let top = if top > 0.0 { top } else { 1.0 };
    let make_up = 1.0 + (1.0 / top - 1.0) * number(settings, "makeUpGain") / 100.0;
    for sample in samples.iter_mut() {
        *sample = (shape(f64::from(*sample), &shaping) * make_up) as f32;
    }
    if checked(settings, "dcBlockingFilter") {
        let pole = TAU * 20.0 / rate - 1.0;
        let blocker = Section::normalized([1.0, -1.0, 0.0], [1.0, pole, 0.0]);
        filter(&[blocker], samples);
    }
}

fn clipped(x: f64, shaping: &Shaping) -> f64 {
    x.clamp(-shaping.threshold, shaping.threshold)
}

/// Smooth bend to full scale past Clipping level.
fn soft_clipped(x: f64, shaping: &Shaping) -> f64 {
    let threshold = shaping.threshold;
    if x.abs() <= threshold {
        return x;
    }
    let room = 1.0 - threshold;
    let bent = if room > 0.0 {
        room * ((x.abs() - threshold) / room).tanh()
    } else {
        0.0
    };
    x.signum() * (threshold + bent)
}

/// Lifts toward full scale `repeats` times from Noise Floor up.
fn levelled(x: f64, shaping: &Shaping) -> f64 {
    let lifted = |y: f64| y.signum() * (1.0 - (1.0 - y.abs().min(1.0)).powi(2));
    if x.abs() < shaping.floor {
        x
    } else {
        repeated(lifted, x, shaping.repeats)
    }
}

/// Odd curve flat at full scale.
fn cubic(x: f64) -> f64 {
    let x = x.clamp(-1.0, 1.0);
    1.5 * (x - x.powi(3) / 3.0)
}

fn repeated(shape: impl Fn(f64) -> f64, x: f64, times: usize) -> f64 {
    (0..times).fold(x, |y, _| shape(y))
}
