//! Noise Gate (audio.noise-gate).

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::{process::selected_audio, project::Project};
use crate::shared::filter::{Pass, butterworth, filter};
use crate::shared::{dynamics::gain, json::Json};
use std::iter;

/// Measured stretch, s.
const BLOCK: f64 = 0.01;

const FUNCTIONS: [(&str, &str); 2] = [
    ("Gate", "gate"),
    ("Analyze Noise Level", "analyze-noise-level"),
];

const LINKING: [(&str, &str); 2] = [
    ("Link Stereo Tracks", "link-stereo-tracks"),
    ("Don't Link Stereo", "dont-link-stereo"),
];

pub const NOISE_GATE: Effect = Effect {
    fields: &[
        Field::choice("selectFunction", "Select Function", &FUNCTIONS),
        Field::choice("stereoLinking", "Stereo Linking", &LINKING),
        Field::number("gateThreshold", "Gate threshold (dB)", (-96.0, -6.0)).at(-40.0),
        Field::number(
            "gateFrequenciesAbove",
            "Gate frequencies above (kHz)",
            (0.0, 10.0),
        ),
        Field::number("levelReduction", "Level reduction (dB)", (-100.0, 0.0)).at(-24.0),
        Field::number("attack", "Attack (ms)", (1.0, 1000.0)).at(10.0),
        Field::number("hold", "Hold (ms)", (0.0, 2000.0)).at(50.0),
        Field::number("decay", "Decay (ms)", (10.0, 4000.0)).at(100.0),
    ],
    reports: noise_level,
    ..Effect::immediate(
        "Noise Gate",
        "effect.noise-gate",
        "Noise Removal and Repair",
        Process::Channels(gate),
    )
};

fn chosen(settings: &Json, arg: &str, value: &str) -> bool {
    settings.get(arg).and_then(Json::as_str) == Some(value)
}

fn gate(channels: &mut [Vec<f32>], settings: &Json, rate: f64) {
    if chosen(settings, "stereoLinking", "dont-link-stereo") {
        channels
            .chunks_mut(1)
            .for_each(|x| gated(x, settings, rate));
    } else {
        gated(channels, settings, rate);
    }
}

/// Gates: lowers highs while every channel is quiet.
fn gated(channels: &mut [Vec<f32>], settings: &Json, rate: f64) {
    let above = number(settings, "gateFrequenciesAbove") * 1000.0;
    let lows = lows(channels, above, rate);
    for (samples, low) in channels.iter_mut().zip(&lows) {
        samples.iter_mut().zip(low).for_each(|(x, low)| *x -= low);
    }
    let threshold = gain(number(settings, "gateThreshold"));
    let open = loud(channels, threshold, (BLOCK * rate).round() as usize);
    let floor = gain(number(settings, "levelReduction"));
    let frames = |arg: &str| number(settings, arg) * rate / 1000.0;
    let step = |arg: &str| (1.0 - floor) / frames(arg).max(1.0);
    let held = held(&open, floor, frames("hold"));
    let gains = eased(held, step("attack"), step("decay"));
    for (samples, low) in channels.iter_mut().zip(lows) {
        let each = samples.iter_mut().zip(low).zip(&gains);
        each.for_each(|((x, low), gain)| *x = (f64::from(*x) * gain) as f32 + low);
    }
}

/// Each channel low-passed at `above` Hz; none at 0 Hz.
fn lows(channels: &[Vec<f32>], above: f64, rate: f64) -> Vec<Vec<f32>> {
    let cut = butterworth(Pass::Low, 4, above.min(rate * 0.49), rate);
    let low = |samples: &Vec<f32>| {
        let mut low = samples.clone();
        if above > 0.0 {
            filter(&cut, &mut low);
        } else {
            low.fill(0.0);
        }
        low
    };
    channels.iter().map(low).collect()
}

/// Per frame: a channel's block reaches `threshold` RMS.
fn loud(channels: &[Vec<f32>], threshold: f64, block: usize) -> Vec<bool> {
    let (frames, block) = (channels.first().map_or(0, Vec::len), block.max(1));
    let rms = |samples: &[f32]| {
        let sum: f64 = samples.iter().map(|x| f64::from(*x).powi(2)).sum();
        (sum / samples.len().max(1) as f64).sqrt()
    };
    let level = |start: usize| {
        let each = channels.iter();
        let levels = each.map(|samples| rms(&samples[start..frames.min(start + block)]));
        levels.fold(0.0, f64::max)
    };
    let starts = (0..frames).step_by(block);
    let blocks = starts.map(|start| iter::repeat_n(level(start) >= threshold, block));
    blocks.flatten().take(frames).collect()
}

/// Per-frame gain: 1 while loud and `hold` frames after, else `floor`.
fn held(open: &[bool], floor: f64, hold: f64) -> Vec<f64> {
    let mut last = None;
    let each = open.iter().enumerate();
    each.map(|(frame, &open)| {
        last = if open { Some(frame) } else { last };
        let quiet = last.is_none_or(|last| (frame - last) as f64 > hold);
        if quiet { floor } else { 1.0 }
    })
    .collect()
}

/// `gains` ramped (`up` before rises, `down` after falls) per frame.
fn eased(mut gains: Vec<f64>, up: f64, down: f64) -> Vec<f64> {
    for frame in (1..gains.len()).rev() {
        gains[frame - 1] = gains[frame - 1].max(gains[frame] - up);
    }
    for frame in 1..gains.len() {
        gains[frame] = gains[frame].max(gains[frame - 1] - down);
    }
    gains
}

fn noise_level(project: &Project, settings: &Json) -> Option<Json> {
    if !chosen(settings, "selectFunction", "analyze-noise-level") {
        return None;
    }
    let span = (project.selection.start, project.selection.end);
    let selected = project.tracks.iter().filter(|track| track.audio_selected());
    let samples = selected.flat_map(|track| selected_audio(track, span));
    let peak = samples.flatten().fold(0.0, |top: f32, x| top.max(x.abs()));
    let level = 20.0 * f64::from(peak).max(1e-5).log10();
    let threshold = (level + 1.0).min(-6.0);
    let message = format!(
        "Peak based on the selection: {level:.1} dB\nSuggested Threshold Setting: {threshold:.1} dB"
    );
    Some(Json::object([("message", message.as_str().into())]))
}
