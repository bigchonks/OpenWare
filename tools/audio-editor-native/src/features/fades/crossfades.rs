//! Crossfade Clips/Tracks (audio.crossfades).

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::{field::Choices, process::by_channel, project::Clip, project::Track};
use crate::shared::json::Json;
use std::f64::consts::FRAC_PI_2;

pub(super) const NO_JOINT: &str = "Crossfade Clips needs a selection across the boundary of two \
    touching clips on a selected track.";

const FADE_TYPES: Choices = &[
    ("Constant Gain", "constant-gain"),
    ("Constant Power 1", "constant-power-1"),
    ("Constant Power 2", "constant-power-2"),
    ("Custom Curve", "custom-curve"),
];

const DIRECTIONS: Choices = &[
    ("Automatic", "automatic"),
    ("Alternating Out / In", "alternating-out-in"),
    ("Alternating In / Out", "alternating-in-out"),
];

const CUSTOM_CURVE: &str = "customCurve";

pub const CROSSFADE_CLIPS: Effect = Effect {
    refuses: |project, _| {
        let span = (project.selection.start, project.selection.end);
        let mut tracks = project.tracks.iter().filter(|track| track.audio_selected());
        let none = tracks.all(|track| joint(track, span).is_none());
        none.then(|| NO_JOINT.into())
    },
    ..Effect::immediate(
        "Crossfade Clips",
        "effect.crossfade-clips",
        "Fading",
        Process::Track(crossfade_clips),
    )
};

pub const CROSSFADE_TRACKS: Effect = Effect {
    fields: &[
        Field::choice("fadeType", "Fade type", FADE_TYPES),
        Field::number(CUSTOM_CURVE, "Custom curve", (0.0, 1.0)),
        Field::choice("fadeDirection", "Fade direction", DIRECTIONS),
    ],
    enables: |settings, arg| arg != CUSTOM_CURVE || chosen(settings, "fadeType") == "custom-curve",
    ..Effect::immediate(
        "Crossfade Tracks",
        "effect.crossfade-tracks",
        "Fading",
        Process::Tracks(crossfade_tracks),
    )
};

fn chosen<'a>(settings: &'a Json, arg: &str) -> &'a str {
    settings.get(arg).and_then(Json::as_str).unwrap_or_default()
}

/// First of two clips touching in the span.
fn joint(track: &Track, (start, end): (f64, f64)) -> Option<usize> {
    let rate = track.rate();
    let touching = |pair: &[Clip]| (pair[0].end(rate) - pair[1].start).abs() < 0.5 / rate;
    let inside = |pair: &[Clip]| start < pair[1].start && pair[1].start < end;
    let mut pairs = track.clips.windows(2);
    pairs.position(|pair| touching(pair) && inside(pair))
}

/// Constant-power crossfade at the joint.
fn crossfade_clips(track: &mut Track, (start, end): (f64, f64), _: &Json) {
    let Some(first) = joint(track, (start, end)) else {
        return;
    };
    let rate = track.rate();
    let (out, into) = (&track.clips[first], &track.clips[first + 1]);
    let before = ((into.start - start.max(out.start)) * rate).round() as usize;
    let after = ((end.min(into.end(rate)) - into.start) * rate).round() as usize;
    let channel = |index: usize| crossfaded([out, into], (before, after), index);
    let channels = (0..track.channels).map(channel).collect();
    let mut joined = Clip::new(out.name.clone(), out.start, channels);
    joined.hidden.before.clone_from(&out.hidden.before);
    joined.hidden.after.clone_from(&into.hidden.after);
    track.clips.splice(first..=first + 1, [joined]);
}

/// Faded channel; tails from hidden audio or 0.
fn crossfaded([out, into]: [&Clip; 2], (before, after): (usize, usize), index: usize) -> Vec<f32> {
    let (ending, starting) = (&out.channels[index], &into.channels[index]);
    let (kept, length) = (ending.len() - before, before + after);
    let trail = hidden(&out.hidden.after, index);
    let mut leaving = ending[kept..].to_vec();
    leaving.extend(&trail[..trail.len().min(after)]);
    leaving.resize(length, 0.0);
    let lead = hidden(&into.hidden.before, index);
    let mut coming = vec![0.0; before.saturating_sub(lead.len())];
    coming.extend(&lead[lead.len().saturating_sub(before)..]);
    coming.extend(&starting[..after]);
    let faded = (0..length).map(|frame| {
        let (rising, falling) = (FRAC_PI_2 * ((frame as f64 + 0.5) / length as f64)).sin_cos();
        (f64::from(leaving[frame]) * falling + f64::from(coming[frame]) * rising) as f32
    });
    let mut joined = ending[..kept].to_vec();
    joined.extend(faded.chain(starting[after..].iter().copied()));
    joined
}

fn hidden(audio: &[Vec<f32>], index: usize) -> &[f32] {
    audio.get(index).map_or(&[], Vec::as_slice)
}

fn crossfade_tracks(tracks: &mut [Track], span: (f64, f64), settings: &Json) -> f64 {
    let selected = tracks.iter_mut().filter(|track| track.audio_selected());
    for (index, track) in selected.enumerate() {
        let out = fades_out(track, span, settings, index);
        let level = |share: f64| rising(settings, if out { 1.0 - share } else { share });
        by_channel(track, span, |audio, _| faded(audio, level));
    }
    span.1
}

/// Scales frames by `level` of position (0 to 1).
fn faded(audio: &mut [Vec<f32>], level: impl Fn(f64) -> f64) {
    let last = audio.first().map_or(0, Vec::len).saturating_sub(1).max(1) as f64;
    for samples in audio {
        let each = samples.iter_mut().enumerate();
        each.for_each(|(frame, sample)| *sample *= level(frame as f64 / last) as f32);
    }
}

/// Alternates if set or undecided.
fn fades_out(track: &Track, span: (f64, f64), settings: &Json, index: usize) -> bool {
    let first = index.is_multiple_of(2);
    match chosen(settings, "fadeDirection") {
        "alternating-out-in" => first,
        "alternating-in-out" => !first,
        _ => automatic(track, span).unwrap_or(first),
    }
}

/// Out if the end is nearer a clip end than the start a clip start.
fn automatic(track: &Track, (start, end): (f64, f64)) -> Option<bool> {
    let rate = track.rate();
    let nearest = |distance: &dyn Fn(&Clip) -> f64| {
        let each = track.clips.iter().map(distance);
        each.fold(f64::MAX, f64::min)
    };
    let into = nearest(&|clip| (clip.start - start).abs());
    let out = nearest(&|clip| (clip.end(rate) - end).abs());
    ((into - out).abs() >= 0.5 / rate).then_some(out < into)
}

/// Fade-in level; higher Custom Curve rises later.
pub(super) fn rising(settings: &Json, share: f64) -> f64 {
    match chosen(settings, "fadeType") {
        "constant-power-1" => (FRAC_PI_2 * share).sin(),
        "constant-power-2" => share.sqrt(),
        "custom-curve" => {
            let bend = (0.99 - 0.98 * number(settings, CUSTOM_CURVE)).powf(2.7);
            (bend.powf(1.0 - share) - bend) / (1.0 - bend)
        }
        _ => share,
    }
}
