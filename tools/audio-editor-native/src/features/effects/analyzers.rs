//! Find Clipping (audio.find-clipping); Beat Finder (audio.beat-finder): labels bass beats B.

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::label::{Label, place};
use crate::model::{process::selected_audio, project::Project, scale::FULL_SCALE};
use crate::shared::json::Json;
use std::f64::consts::TAU;

/// Message and result when nothing clips.
pub(super) const NONE_FOUND: &str = "No clipping found";

const fn threshold(arg: &'static str, label: &'static str) -> Field {
    Field::number(arg, label, (1.0, i32::MAX as f64))
        .at(3.0)
        .whole()
        .plain()
}

/// Find Clipping; its dialog applies it.
pub const FIND_CLIPPING: Effect = Effect {
    fields: &[
        threshold("startThreshold", "Start threshold (samples)"),
        threshold("stopThreshold", "Stop threshold (samples)"),
    ],
    reports: |project, settings| {
        let none = clipped(project, settings).is_empty();
        none.then(|| Json::object([("message", NONE_FOUND.into())]))
    },
    ..Effect::immediate(
        "Find Clipping",
        "analyze.find-clipping",
        "Analyze",
        Process::Project(find_clipping),
    )
};

fn find_clipping(project: &mut Project, settings: &Json) -> Result<Json, String> {
    project.add_found("Find Clipping", "Clipping", clipped(project, settings));
    Ok(Json::object(Vec::new()))
}

/// A Clipped label per run per selected channel, in time order.
fn clipped(project: &Project, settings: &Json) -> Vec<Label> {
    let span = (project.selection.start, project.selection.end);
    let start = number(settings, "startThreshold") as usize;
    let stop = number(settings, "stopThreshold") as usize;
    let mut labels = Vec::new();
    for track in project.tracks.iter().filter(|track| track.audio_selected()) {
        let time = |frame: usize| span.0 + frame as f64 / track.rate();
        for samples in selected_audio(track, span) {
            for (first, last) in runs(&samples, (start, stop)) {
                let times = (time(first), time(last));
                place(&mut labels, Label::new("Clipped", times));
            }
        }
    }
    labels
}

/// (first, last) of runs of `start`+ full-scale samples; gaps < `stop` join, open end dropped.
fn runs(samples: &[f32], (start, stop): (usize, usize)) -> Vec<(usize, usize)> {
    let full: Vec<_> = samples.iter().map(|x| x.abs() >= FULL_SCALE).collect();
    let (mut runs, mut open, mut at) = (Vec::new(), None, 0);
    for stretch in full.chunk_by(|a, b| a == b) {
        let (first, clips) = (at, stretch[0]);
        at += stretch.len();
        let long = stretch.len() >= if clips { start } else { stop };
        match (clips, open, long) {
            (true, None, true) => open = Some(first),
            (false, Some(from), true) => {
                runs.push((from, first - 1));
                open = None;
            }
            _ => {}
        }
    }
    runs
}

/// Bass cutoff, Hz.
const BASS: f64 = 50.0;

/// Level smoothing cutoff, Hz.
const SMOOTH: f64 = 10.0;

const FLOOR: f64 = 0.001;

/// Envelope tenfold rise/fall times, s.
const RISE: f64 = 0.01;
const FALL: f64 = 0.1;

/// Level readings per second.
const READINGS: f64 = 1000.0;

pub const BEAT_FINDER: Effect = Effect {
    fields: &[
        Field::number("thresholdPercentage", "Threshold Percentage", (5.0, 100.0))
            .at(65.0)
            .whole(),
    ],
    ..Effect::immediate(
        "Beat Finder",
        "analyze.beat-finder",
        "Analyze",
        Process::Project(beat_finder),
    )
};

/// Labels B where bass rises past the threshold share of its peak.
fn beat_finder(project: &mut Project, settings: &Json) -> Result<Json, String> {
    let span = (project.selection.start, project.selection.end);
    let share = number(settings, "thresholdPercentage") / 100.0;
    let mut labels = Vec::new();
    for track in project.tracks.iter().filter(|track| track.audio_selected()) {
        let levels = bass_levels(&selected_audio(track, span), track.rate());
        let threshold = share * levels.iter().copied().fold(0.0, f64::max);
        let mut below = true;
        for (reading, level) in levels.into_iter().enumerate() {
            let time = span.0 + reading as f64 / READINGS;
            if below && level > threshold {
                place(&mut labels, Label::new("B", (time, time)));
            }
            below = level < threshold;
        }
    }
    project.add_found("Beat Finder", "Beat Finder", labels);
    Ok(Json::object(Vec::new()))
}

/// Smoothed bass envelope of the first two channels.
fn bass_levels(audio: &[Vec<f32>], rate: f64) -> Vec<f64> {
    let frames = audio.first().map_or(0, Vec::len);
    let mixed = (0..frames).map(|frame| {
        let channels = audio.iter().take(2);
        channels.map(|samples| f64::from(samples[frame])).sum()
    });
    let bass = low_pass(mixed, BASS, rate);
    let smooth = low_pass(envelope(&bass, rate).into_iter(), SMOOTH, rate);
    let step = (rate / READINGS).max(1.0);
    let readings = (0..).map(|reading| (reading as f64 * step) as usize);
    readings
        .take_while(|frame| *frame < frames)
        .map(|frame| smooth[frame])
        .collect()
}

/// One-pole low-pass.
fn low_pass(samples: impl Iterator<Item = f64>, frequency: f64, rate: f64) -> Vec<f64> {
    let share = 1.0 - (-TAU * frequency / rate).exp();
    let mut level = 0.0;
    samples
        .map(|sample| {
            level += (sample - level) * share;
            level
        })
        .collect()
}

/// Peak envelope, at least FLOOR, rising ahead per RISE, falling per FALL.
fn envelope(samples: &[f64], rate: f64) -> Vec<f64> {
    let rise = 10f64.powf(1.0 / (RISE * rate));
    let fall = 10f64.powf(-1.0 / (FALL * rate));
    let mut ahead = vec![FLOOR; samples.len()];
    let mut coming = FLOOR;
    for (frame, sample) in samples.iter().enumerate().rev() {
        coming = (coming / rise).max(sample.abs()).max(FLOOR);
        ahead[frame] = coming;
    }
    let mut level = FLOOR;
    let each = ahead.into_iter();
    each.map(|peak| {
        level = (level * fall).max(peak);
        level
    })
    .collect()
}
