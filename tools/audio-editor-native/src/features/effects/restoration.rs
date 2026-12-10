//! Click Removal (audio.click-removal), Clip Fix (audio.clip-fix) and Repair (audio.repair).

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::{meters::peak, process::by_channel, project::Project, project::Track};
use crate::shared::json::Json;

/// Window a click must stand out from.
const SPAN: usize = 2048;

const MENU: &str = "Noise Removal and Repair";

pub const CLICK_REMOVAL: Effect = Effect {
    fields: &[
        Field::number(
            "threshold",
            "Threshold (lower is more sensitive)",
            (0.0, 900.0),
        )
        .at(200.0)
        .whole(),
        Field::number(
            "maxSpikeWidth",
            "Max Spike Width (higher is more sensitive)",
            (0.0, 40.0),
        )
        .at(20.0)
        .whole(),
    ],
    ..Effect::immediate(
        "Click Removal",
        "effect.click-removal",
        MENU,
        Process::Channel(remove),
    )
};

/// Bridges spikes up to Max Spike Width that stand out by Threshold/50.
pub(super) fn remove(samples: &mut [f32], settings: &Json, _: f64) {
    let around = square_sums(samples);
    let ratio = number(settings, "threshold") / 50.0;
    let length = samples.len();
    let limit = |centre: usize| {
        let from = centre.saturating_sub(SPAN / 2);
        let to = (centre + SPAN / 2).min(length);
        ratio * mean_square(&around, from, to)
    };
    let widest = number(settings, "maxSpikeWidth") as usize;
    let widths = std::iter::successors(Some(1), |width| Some(width * 2));
    for width in widths.take_while(|&width| width <= widest) {
        removed(samples, width, &limit);
    }
}

/// Running square sums, from 0.
fn square_sums(samples: &[f32]) -> Vec<f64> {
    let sums = samples.iter().scan(0.0, |total, &sample| {
        *total += f64::from(sample).powi(2);
        Some(*total)
    });
    std::iter::once(0.0).chain(sums).collect()
}

fn mean_square(sums: &[f64], from: usize, to: usize) -> f64 {
    (sums[to] - sums[from]) / to.saturating_sub(from).max(1) as f64
}

/// Bridges short runs of `width` windows louder than `limit`.
fn removed(out: &mut [f32], width: usize, limit: &impl Fn(usize) -> f64) {
    let sums = square_sums(out);
    let mut first = None;
    for start in 0..(out.len() + 1).saturating_sub(width) {
        let end = start + width;
        if mean_square(&sums, start, end) > limit(start + width.div_ceil(2)) {
            first = first.or(Some(start));
        } else if let Some(open) = first.take().filter(|open| end - 1 - open <= 2 * width) {
            bridge(out, open, end - 1);
        }
    }
}

/// Redraws `first..end` as a line between neighbours.
fn bridge(out: &mut [f32], first: usize, end: usize) {
    let before = first.checked_sub(1).map_or(0.0, |index| out[index]);
    let after = out.get(end).copied().unwrap_or(0.0);
    let span = (end - first + 1) as f32;
    for (step, sample) in out[first..end].iter_mut().enumerate() {
        *sample = before + (after - before) * (step + 1) as f32 / span;
    }
}

pub const CLIP_FIX: Effect = Effect {
    fields: &[
        Field::number(
            "thresholdOfClipping",
            "Threshold of Clipping (%)",
            (0.0, 100.0),
        )
        .at(95.0),
        Field::number(
            "reduceAmplitudeToAllowForRestoredPeaks",
            "Reduce amplitude to allow for restored peaks (dB)",
            (-30.0, 0.0),
        )
        .at(-9.0),
    ],
    ..Effect::immediate("Clip Fix", "effect.clip-fix", MENU, Process::Channel(fix))
};

/// Lowers `samples`, then redraws clipped runs.
pub(super) fn fix(samples: &mut [f32], settings: &Json, _: f64) {
    let top = peak(samples);
    let share = number(settings, "thresholdOfClipping") / 100.0;
    let limit = (f64::from(top) * share).max(f64::MIN_POSITIVE) as f32;
    let reduce = number(settings, "reduceAmplitudeToAllowForRestoredPeaks");
    let gain = 10f64.powf(reduce / 20.0) as f32;
    let clipped: Vec<_> = samples.iter().map(|sample| sample.abs() >= limit).collect();
    samples.iter_mut().for_each(|sample| *sample *= gain);
    let mut first = 0;
    while first < samples.len() {
        let run = clipped[first..].iter().take_while(|&&at| at).count();
        if run > 0 {
            redraw(samples, first, first + run);
        }
        first += run + 1;
    }
}

/// Redraws `first..end` as a parabola matching slopes.
fn redraw(samples: &mut [f32], first: usize, end: usize) {
    let last = samples.len() as isize - 1;
    let level = |index: isize| f64::from(samples[index.clamp(0, last) as usize]);
    let (first, end) = (first as isize, end as isize);
    let (before, after) = (level(first - 1), level(end));
    let span = (end - first + 1) as f64;
    let slopes = (before - level(first - 2)) - (level(end + 1) - after);
    let bulge = slopes * span / 2.0;
    for index in first..end {
        let t = (index - first + 1) as f64 / span;
        let value = before + (after - before) * t + bulge * t * (1.0 - t);
        samples[index as usize] = value as f32;
    }
}

/// Max samples Repair rebuilds.
const MOST: usize = 128;

/// Repair, without a dialog.
pub const REPAIR: Effect = Effect {
    refuses: too_long,
    ..Effect::immediate("Repair", "effect.repair", MENU, Process::Track(repair))
};

fn frames((start, end): (f64, f64), rate: f64) -> (usize, usize) {
    let frame = |time: f64| (time * rate).round().max(0.0) as usize;
    (frame(start), frame(end))
}

/// Refuses selections over MOST samples.
fn too_long(project: &Project, _: &Json) -> Option<String> {
    let span = (project.selection.start, project.selection.end);
    let mut selected = project.tracks.iter().filter(|track| track.audio_selected());
    let long = |track: &Track| {
        let (first, end) = frames(span, track.rate());
        end - first > MOST
    };
    let text = format!(
        "The Repair effect is intended to be used on very short sections of damaged audio (up to \
         {MOST} samples). Zoom in and select a tiny fraction of a second to repair."
    );
    selected.any(long).then_some(text)
}

fn repair(track: &mut Track, span: (f64, f64), _: &Json) {
    let rate = track.rate();
    let (first, end) = frames(span, rate);
    let from = first.saturating_sub(2);
    let around = (from as f64 / rate, (end + 2) as f64 / rate);
    by_channel(track, around, |audio, _| {
        let each = audio.iter_mut();
        each.for_each(|samples| rebuild(samples, first - from, end - from));
    });
}

/// Rebuilds `first..end` as a cubic matching both sides.
pub(super) fn rebuild(samples: &mut [f32], first: usize, end: usize) {
    let Some(top) = samples.len().checked_sub(1) else {
        return;
    };
    let at = |index: usize| f64::from(samples[index.min(top)]);
    let steps = (end - first + 1) as f64;
    let (from, to) = (at(first.max(1) - 1), at(end));
    let leaving = (from - at(first.max(2) - 2)) * steps;
    let arriving = (at(end + 1) - to) * steps;
    for (step, index) in (first..end.min(top + 1)).enumerate() {
        let t = (step + 1) as f64 / steps;
        let out = (1.0 - t).powi(2) * ((1.0 + 2.0 * t) * from + t * leaving);
        let into = t.powi(2) * ((3.0 - 2.0 * t) * to + (t - 1.0) * arriving);
        samples[index] = (out + into) as f32;
    }
}
