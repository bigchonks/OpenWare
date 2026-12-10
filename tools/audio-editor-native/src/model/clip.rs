//! A clip: a block of audio on a track, with the audio a trim hid at either end of it.

use crate::shared::json::Json::{self, Number};
use std::{borrow::Cow, iter::once};

/// A block of audio on a track: its samples at the track's rate, one list per channel.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Clip {
    pub name: String,
    /// Where the clip starts on the timeline, in seconds.
    pub start: f64,
    pub channels: Vec<Vec<f32>>,
    /// The audio trimming its edges hid, which trimming them back shows again.
    pub hidden: Hidden,
    /// Volume envelope: sorted (seconds in, level) points; empty is full level.
    pub envelope: Vec<(f64, f64)>,
    /// The pitch and speed the clip plays at, which its audio already holds.
    pub stretch: Stretch,
}

/// What the Pitch and Speed menu items, their shortcut and a clip's Clip pitch and Clip speed
/// buttons ask for: the dialog of the clip its track and index name, else of the first clip the
/// selection is in.
pub const PITCH_SPEED_DIALOG: &str = "clip.pitch-speed-dialog";

/// A clip's pitch and speed, as the Pitch and Speed dialog sets them.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stretch {
    /// The change of pitch in semitones, with cents as hundredths, such as 3 or -0.5.
    pub pitch: f64,
    /// The speed in percent: at 200 the clip plays in half the time.
    pub speed: f64,
    /// Whether its audio was stretched in the way suited to speech.
    pub voice: bool,
}

impl Default for Stretch {
    fn default() -> Stretch {
        Stretch {
            pitch: 0.0,
            speed: 100.0,
            voice: false,
        }
    }
}

impl Stretch {
    /// Whether the pitch or the speed differs from the clip's own.
    pub fn changed(&self) -> bool {
        self.pitch != 0.0 || self.speed != 100.0
    }
}

/// The audio hidden before a clip's start and after its end, one list per channel; no lists while
/// nothing is hidden there.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Hidden {
    pub before: Vec<Vec<f32>>,
    pub after: Vec<Vec<f32>>,
}

impl Clip {
    /// A clip called `name` holding `channels` from `start`, with nothing hidden.
    pub fn new(name: String, start: f64, channels: Vec<Vec<f32>>) -> Clip {
        Clip {
            name,
            start,
            channels,
            ..Clip::default()
        }
    }

    /// Envelope level `time` s in.
    pub fn level(&self, time: f64) -> f64 {
        level(&self.envelope, time, 1.0)
    }

    /// Its channels at `rate` with the envelope applied.
    pub fn enveloped(&self, rate: f64) -> Cow<'_, [Vec<f32>]> {
        if self.envelope.is_empty() {
            return Cow::Borrowed(&self.channels);
        }
        let levels: Vec<f32> = (0..self.frames())
            .map(|frame| self.level(frame as f64 / rate) as f32)
            .collect();
        let scaled = |channel: &Vec<f32>| {
            let samples = channel.iter().zip(&levels);
            samples.map(|(sample, level)| sample * level).collect()
        };
        Cow::Owned(self.channels.iter().map(scaled).collect())
    }

    /// Envelope cut to `from`..=`to` s, timed from `from`.
    fn envelope_part(&self, from: f64, to: f64) -> Vec<(f64, f64)> {
        let beyond =
            |edge: f64, side: f64| self.envelope.iter().any(|(at, _)| (at - edge) * side > 0.0);
        let [first, last] = [(from, -1.0), (to, 1.0)]
            .map(|(edge, side)| beyond(edge, side).then(|| (edge, self.level(edge))));
        let inside = self
            .envelope
            .iter()
            .copied()
            .filter(|(at, _)| (from..=to).contains(at));
        let points = first.into_iter().chain(inside).chain(last);
        points.map(|(at, level)| (at - from, level)).collect()
    }

    pub fn frames(&self) -> usize {
        self.channels.first().map_or(0, Vec::len)
    }

    /// Where the clip ends on the timeline when it plays at `rate`.
    pub fn end(&self, rate: f64) -> f64 {
        self.start + self.frames() as f64 / rate
    }

    /// The clip's frames from `from` to `to`, a clip of the same name where they lie at `rate`,
    /// keeping the audio hidden beyond the ends of the clip it shares.
    pub(super) fn part(&self, from: usize, to: usize, rate: f64) -> Clip {
        let samples = |channel: &Vec<f32>| channel.get(from..to).unwrap_or_default().to_vec();
        let start = self.start + from as f64 / rate;
        let mut part = Clip::new(
            self.name.clone(),
            start,
            self.channels.iter().map(samples).collect(),
        );
        part.envelope = self.envelope_part(from as f64 / rate, to as f64 / rate);
        part.stretch = self.stretch;
        if from == 0 {
            part.hidden.before.clone_from(&self.hidden.before);
        }
        if to >= self.frames() {
            part.hidden.after.clone_from(&self.hidden.after);
        }
        part
    }

    /// The time halfway through the clip, which tells which side of a split it lies on.
    pub fn middle(&self, rate: f64) -> f64 {
        (self.start + self.end(rate)) / 2.0
    }

    /// How many frames are hidden before its start and after its end.
    pub fn hidden_frames(&self) -> (usize, usize) {
        let frames = |audio: &Vec<Vec<f32>>| audio.first().map_or(0, Vec::len);
        (frames(&self.hidden.before), frames(&self.hidden.after))
    }

    /// Moves its start so the clip shows `frames` frames of the audio hidden before it and its
    /// own, keeping its end; what it no longer shows is hidden.
    pub fn show_from_start(&mut self, frames: usize, rate: f64) {
        let before = self.frames() as f64;
        let hidden = matched(&mut self.hidden.before, self.channels.len());
        for (shown, hidden) in self.channels.iter_mut().zip(hidden) {
            let mut all = std::mem::take(hidden);
            all.append(shown);
            *shown = all.split_off(all.len().saturating_sub(frames));
            *hidden = all;
        }
        let moved = (before - self.frames() as f64) / rate;
        self.start += moved;
        self.envelope.iter_mut().for_each(|(at, _)| *at -= moved);
    }

    /// Moves its end so the clip shows `frames` frames of its own audio and the audio hidden after
    /// it, keeping its start; what it no longer shows is hidden.
    pub fn show_to_end(&mut self, frames: usize) {
        let hidden = matched(&mut self.hidden.after, self.channels.len());
        for (shown, hidden) in self.channels.iter_mut().zip(hidden) {
            let mut all = std::mem::take(shown);
            all.append(hidden);
            *hidden = all.split_off(frames.min(all.len()));
            *shown = all;
        }
    }
}

/// Envelope of `clips` joined from `start`; empty if none has points.
pub fn joined_envelope(clips: &[Clip], start: f64, rate: f64) -> Vec<(f64, f64)> {
    if clips.iter().all(|clip| clip.envelope.is_empty()) {
        return Vec::new();
    }
    let points = |clip: &Clip| {
        let length = clip.frames() as f64 / rate;
        let [first, last] = [0.0, length].map(|at| (at, clip.level(at)));
        let all = once(first)
            .chain(clip.envelope.iter().copied())
            .chain(once(last));
        let shift = ((clip.start - start) * rate).round() / rate;
        let shifted = all.map(|(at, level)| (at + shift, level));
        shifted.collect::<Vec<_>>()
    };
    let mut joined: Vec<(f64, f64)> = clips.iter().flat_map(points).collect();
    joined.dedup();
    joined
}

/// `hidden` with a list for each of `count` channels; hidden audio of another number of channels
/// no longer belongs to the clip, so it is dropped.
fn matched(hidden: &mut Vec<Vec<f32>>, count: usize) -> &mut Vec<Vec<f32>> {
    if hidden.len() != count {
        *hidden = vec![Vec::new(); count];
    }
    hidden
}

/// Envelope `points` at `time`: linear between points, flat beyond, `none` if none.
pub fn level(points: &[(f64, f64)], time: f64, none: f64) -> f64 {
    let after = points.partition_point(|(at, _)| *at <= time);
    let before = after.checked_sub(1).and_then(|at| points.get(at));
    match (before, points.get(after)) {
        (Some(&(t0, v0)), Some(&(t1, v1))) => v0 + (v1 - v0) * (time - t0) / (t1 - t0),
        (Some(&(_, value)), None) | (None, Some(&(_, value))) => value,
        (None, None) => none,
    }
}

/// `points` as the state lists them: timeline times from `start`, values as `key`.
pub fn listed(points: &[(f64, f64)], (start, key): (f64, &'static str)) -> Json {
    let point = |&(at, value): &(f64, f64)| [("time", Number(start + at)), (key, Number(value))];
    points.iter().map(|at| Json::object(point(at))).collect()
}
