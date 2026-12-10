//! Legacy Compressor/Limiter (audio.legacy-dynamics).

use crate::model::effect::{Effect, Field, Process, checked, number};
use crate::shared::dynamics::{gain, peaks, scale, step};
use crate::shared::json::Json;

pub const LEGACY_COMPRESSOR: Effect = Effect {
    fields: &[
        Field::number("threshold", "Threshold (dB)", (-60.0, -1.0)).at(-12.0),
        Field::number("noiseFloor", "Noise Floor (dB)", (-80.0, -20.0)).at(-40.0),
        Field::number("ratio", "Ratio", (1.1, 10.0)).at(2.0),
        Field::number("attackTime", "Attack Time (secs)", (0.1, 5.0)).at(0.2),
        Field::number("releaseTime", "Release Time (secs)", (1.0, 30.0)).at(1.0),
        Field::switch(MAKE_UP, "Make-up gain for 0 dB after compressing").at(1.0),
        Field::switch("compressBasedOnPeaks", "Compress based on Peaks"),
    ],
    ..Effect::immediate(
        "Legacy Compressor",
        "effect.legacy-compressor",
        "Legacy",
        Process::Channels(compress),
    )
};

const MAKE_UP: &str = "makeUpGainFor0DbAfterCompressing";

const TYPES: [(&str, &str); 4] = [
    ("Soft Limit", "soft-limit"),
    ("Hard Limit", "hard-limit"),
    ("Soft Clip", "soft-clip"),
    ("Hard Clip", "hard-clip"),
];

pub const LEGACY_LIMITER: Effect = Effect {
    fields: &[
        Field::choice("type", "Type", &TYPES),
        Field::number(
            "inputGainMonoLeft",
            "Input Gain (dB) mono/Left",
            (0.0, 10.0),
        )
        .plain(),
        Field::number("inputGainRight", "Input Gain (dB) Right", (0.0, 10.0)).plain(),
        Field::number("limitTo", "Limit to (dB)", (-10.0, 0.0))
            .at(-3.0)
            .plain(),
        Field::number("hold", "Hold (ms)", (1.0, 50.0))
            .at(10.0)
            .plain(),
        Field::choice(
            "applyMakeUpGain",
            "Apply Make-up Gain",
            &[("No", "false"), ("Yes", "true")],
        ),
    ],
    ..Effect::immediate(
        "Legacy Limiter",
        "effect.legacy-limiter",
        "Legacy",
        Process::Channels(limit),
    )
};

/// By the loudest channel's RMS (or peak), plus make-up.
fn compress(channels: &mut [Vec<f32>], settings: &Json, rate: f64) {
    let power = 2 - i32::from(checked(settings, "compressBasedOnPeaks"));
    let time = |arg: &str| step(number(settings, arg) * 1000.0, rate);
    let powers = peaks(channels).into_iter().map(|x| x.powi(power));
    let followed = followed(powers, time("attackTime"), time("releaseTime"));
    let levels = followed.map(|x| x.powf(1.0 / f64::from(power)));
    scale(channels, &compression(levels, settings));
    let top = peaks(channels).into_iter().fold(0.0, f64::max);
    if checked(settings, MAKE_UP) && top > 0.0 {
        reshape(channels.iter_mut().flatten(), |sample| sample / top);
    }
}

/// Steps `attack`/`release` of the way to each level.
fn followed(
    levels: impl Iterator<Item = f64>,
    attack: f64,
    release: f64,
) -> impl Iterator<Item = f64> {
    let mut level = 0.0;
    levels.map(move |each| {
        let share = if each > level { attack } else { release };
        level += (each - level) * share;
        level
    })
}

/// Ratio above Threshold; held below Noise Floor.
fn compression(levels: impl Iterator<Item = f64>, settings: &Json) -> Vec<f64> {
    let threshold = gain(number(settings, "threshold"));
    let floor = gain(number(settings, "noiseFloor"));
    let exponent = 1.0 - 1.0 / number(settings, "ratio");
    let mut held = 1.0;
    let each = |level: f64| {
        if level >= floor {
            held = (threshold / level).powf(exponent).min(1.0);
        }
        held
    };
    levels.map(each).collect()
}

/// Input gain, Type limit, optional make-up to 0 dB.
fn limit(channels: &mut [Vec<f32>], settings: &Json, rate: f64) {
    let args = ["inputGainMonoLeft", "inputGainRight"];
    for (samples, arg) in channels.iter_mut().zip(args) {
        let raise = gain(number(settings, arg));
        reshape(samples, |sample| sample * raise);
    }
    let limit = gain(number(settings, "limitTo"));
    let hold = number(settings, "hold") * rate / 1000.0;
    let all = channels.iter_mut().flatten();
    match settings.get("type").and_then(Json::as_str) {
        Some("hard-clip") => reshape(all, |sample| sample.clamp(-limit, limit)),
        Some("soft-clip") => reshape(all, |sample| limit * (sample / limit).tanh()),
        Some("hard-limit") => held_within(channels, limit, hold, f64::min),
        _ => held_within(channels, limit, hold, soft_limited),
    }
    if checked(settings, "applyMakeUpGain") {
        reshape(channels.iter_mut().flatten(), |sample| sample / limit);
    }
}

fn reshape<'a>(samples: impl IntoIterator<Item = &'a mut f32>, shape: impl Fn(f64) -> f64) {
    for sample in samples {
        *sample = shape(f64::from(*sample)) as f32;
    }
}

/// Limits peaks via `curve`, ramping over `hold` frames.
fn held_within(channels: &mut [Vec<f32>], limit: f64, hold: f64, curve: fn(f64, f64) -> f64) {
    let needed = |size: f64| {
        if size > 0.0 {
            curve(size, limit) / size
        } else {
            1.0
        }
    };
    let mut gains: Vec<f64> = peaks(channels).into_iter().map(needed).collect();
    let most = 1.0 / hold.max(1.0);
    ramp(gains.iter_mut().rev(), most);
    ramp(gains.iter_mut(), most);
    scale(channels, &gains);
}

/// Caps each gain's rise at `most`.
fn ramp<'a>(gains: impl Iterator<Item = &'a mut f64>, most: f64) {
    let mut last = f64::INFINITY;
    for gain in gains {
        *gain = gain.min(last + most);
        last = *gain;
    }
}

/// Linear to `limit`/2, then bends to `limit`.
fn soft_limited(size: f64, limit: f64) -> f64 {
    let knee = limit / 2.0;
    if size <= knee {
        size
    } else {
        knee + (limit - knee) * ((size - knee) / (limit - knee)).tanh()
    }
}
