//! Filters that pass some frequencies and cut others, built of first- and second-order sections
//! run one after another, as the Audio EQ Cookbook gives them.

use crate::shared::json::Json;
use std::f64::consts::PI;

/// Which frequencies a filter passes: those below its cutoff or those above it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Pass {
    Low,
    High,
}

/// A section of a filter: the coefficients of its numerator and of its denominator after the
/// leading 1, which a first-order section leaves at 0 past its first power.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Section {
    b: [f64; 3],
    a: [f64; 2],
}

impl Section {
    /// A first-order section that passes `pass` of `frequency` and falls by 6 dB per octave
    /// beyond it, at `rate`.
    pub fn first_order(pass: Pass, frequency: f64, rate: f64) -> Section {
        let k = (PI * frequency / rate).tan();
        let a = [(k - 1.0) / (k + 1.0), 0.0];
        let gain = match pass {
            Pass::Low => [k, k],
            Pass::High => [1.0, -1.0],
        };
        let b = [gain[0] / (k + 1.0), gain[1] / (k + 1.0), 0.0];
        Section { b, a }
    }

    /// A second-order section of quality `q` that passes `pass` of `frequency` and falls by 12 dB
    /// per octave beyond it, at `rate`.
    pub fn second_order(pass: Pass, frequency: f64, q: f64, rate: f64) -> Section {
        let angle = 2.0 * PI * frequency / rate;
        let (cos, alpha) = (angle.cos(), angle.sin() / (2.0 * q));
        let edge = match pass {
            Pass::Low => 1.0 - cos,
            Pass::High => -(1.0 + cos),
        };
        let b = [edge.abs() / 2.0, edge, edge.abs() / 2.0];
        Section::normalized(b, [1.0 + alpha, -2.0 * cos, 1.0 - alpha])
    }

    /// Band-pass around `frequency` at `rate`, narrower for higher `q`, 6 dB/octave sides.
    pub fn band(frequency: f64, q: f64, rate: f64) -> Section {
        let angle = 2.0 * PI * frequency / rate;
        let (edge, alpha) = (-2.0 * angle.cos(), angle.sin() / (2.0 * q));
        Section::normalized([alpha, 0.0, -alpha], [1.0 + alpha, edge, 1.0 - alpha])
    }

    /// A second-order section that removes a band around `frequency` at `rate`, the narrower the
    /// higher its quality `q` is, and passes the rest unchanged.
    pub fn notch(frequency: f64, q: f64, rate: f64) -> Section {
        let angle = 2.0 * PI * frequency / rate;
        let (edge, alpha) = (-2.0 * angle.cos(), angle.sin() / (2.0 * q));
        Section::normalized([1.0, edge, 1.0], [1.0 + alpha, edge, 1.0 - alpha])
    }

    /// A second-order shelf that changes the frequencies on the `pass` side of `frequency` by
    /// `gain` dB and leaves the others, easing between them over about two octaves, at `rate`.
    pub fn shelf(pass: Pass, frequency: f64, gain: f64, rate: f64) -> Section {
        let angle = 2.0 * PI * frequency / rate;
        let size = 10f64.powf(gain / 40.0);
        let side = if pass == Pass::Low { 1.0 } else { -1.0 };
        let (cos, slope) = (side * angle.cos(), (2.0 * size).sqrt() * angle.sin());
        let (near, far) = (
            size + 1.0 - (size - 1.0) * cos,
            size + 1.0 + (size - 1.0) * cos,
        );
        let (rise, fall) = (
            size - 1.0 - (size + 1.0) * cos,
            size - 1.0 + (size + 1.0) * cos,
        );
        let b = [
            size * (near + slope),
            2.0 * side * size * rise,
            size * (near - slope),
        ];
        Section::normalized(b, [far + slope, -2.0 * side * fall, far - slope])
    }

    /// Peak EQ: `gain` dB around `frequency` at `rate`, narrower for higher `q`.
    pub fn peak(frequency: f64, q: f64, gain: f64, rate: f64) -> Section {
        let size = 10f64.powf(gain / 40.0);
        let angle = 2.0 * PI * frequency / rate;
        let (edge, alpha) = (-2.0 * angle.cos(), angle.sin() / (2.0 * q));
        let (raise, lower) = (alpha * size, alpha / size);
        Section::normalized(
            [1.0 + raise, edge, 1.0 - raise],
            [1.0 + lower, edge, 1.0 - lower],
        )
    }

    /// Output for `input`, advancing `state` (zeros at rest).
    pub fn next(&self, input: f64, state: &mut [f64; 2]) -> f64 {
        let ([b0, b1, b2], [a1, a2]) = (self.b, self.a);
        let output = b0 * input + state[0];
        state[0] = b1 * input - a1 * output + state[1];
        state[1] = b2 * input - a2 * output;
        output
    }

    /// The section whose numerator is `b` and denominator `a`, divided through by `a`'s first.
    pub fn normalized(b: [f64; 3], a: [f64; 3]) -> Section {
        let b = b.map(|coefficient| coefficient / a[0]);
        let a = [a[1] / a[0], a[2] / a[0]];
        Section { b, a }
    }
}

/// The sections of a Butterworth filter of `order` that passes `pass` of `frequency` and falls by
/// 6 dB per octave per order beyond it, at `rate`: as flat as can be in the band it passes.
pub fn butterworth(pass: Pass, order: usize, frequency: f64, rate: f64) -> Vec<Section> {
    let pairs = (0..order / 2).map(|pair| {
        let angle = PI * (2 * pair + 1) as f64 / (2 * order) as f64;
        Section::second_order(pass, frequency, 1.0 / (2.0 * angle.sin()), rate)
    });
    let odd = (order % 2 == 1).then(|| Section::first_order(pass, frequency, rate));
    pairs.chain(odd).collect()
}

/// Runs `samples` through each of `sections` in turn, each starting at rest.
pub fn filter(sections: &[Section], samples: &mut [f32]) {
    for section in sections {
        let mut state = [0.0; 2];
        for sample in samples.iter_mut() {
            *sample = section.next(f64::from(*sample), &mut state) as f32;
        }
    }
}

/// dB at `frequency` on sorted (Hz, dB) `points`: log-linear between, flat beyond, 0 if none.
pub fn curve_gain(points: &[(f64, f64)], frequency: f64) -> f64 {
    let after = points.partition_point(|(at, _)| *at <= frequency);
    let before = after.checked_sub(1).and_then(|before| points.get(before));
    match (before, points.get(after)) {
        (Some(&(low, from)), Some(&(high, to))) => {
            from + (to - from) * (frequency / low).ln() / (high / low).ln()
        }
        (Some(&(_, gain)), None) | (None, Some(&(_, gain))) => gain,
        (None, None) => 0.0,
    }
}

/// A curve setting's valid (Hz, dB) points, lowest first.
pub fn curve_points(points: Option<&Json>) -> Vec<(f64, f64)> {
    let point = |point: &Json| {
        let frequency = point.get("frequency")?.as_f64().filter(|at| *at > 0.0)?;
        Some((frequency, point.get("gain")?.as_f64()?))
    };
    let points = points.map_or(&[][..], |points| points.as_array());
    let mut points: Vec<(f64, f64)> = points.iter().filter_map(point).collect();
    points.sort_by(|one, other| one.0.total_cmp(&other.0));
    points
}

/// The curve setting holding `points`.
pub fn curve_setting(points: &[(f64, f64)]) -> Json {
    let point = |&(frequency, gain): &(f64, f64)| {
        let gain = Json::Number(gain);
        Json::object([("frequency", Json::Number(frequency)), ("gain", gain)])
    };
    Json::Array(points.iter().map(point).collect())
}
