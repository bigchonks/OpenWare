//! Mixing tracks down to the channels and sample rate of an exported file.

use crate::model::{mixing::audible, project::Project, project::Track};
use std::f64::consts::PI;

/// How long micro-fades last at the start and the end of playback, in seconds.
const MICRO_FADE: f64 = 0.005;

/// The tracks' audio from `start` to `end` s at `rate` Hz in `channels` channels, each at its
/// gain and pan, summed without limiting: a mono track sounds in every channel, and a stereo one
/// mixed to mono is the average of its channels. A track at another rate is resampled through a
/// filter `taps` samples wide on each side.
pub fn mix(
    tracks: &[&Track],
    (start, end): (f64, f64),
    (rate, channels): (u32, usize),
    taps: f64,
) -> Vec<Vec<f32>> {
    let frames = ((end - start) * f64::from(rate)).round() as usize;
    let mut mixed = vec![vec![0.0; frames]; channels];
    for track in tracks {
        let audio = track.realtime.heard(render(track, start, end), track.rate);
        let audio: Vec<_> = audio
            .iter()
            .map(|channel| resample(channel, (track.rate, rate), taps))
            .collect();
        let weight = 1.0 / audio.len().div_ceil(channels) as f32;
        for (index, out) in mixed.iter_mut().enumerate() {
            let sources = match channels < audio.len() {
                true => &audio[..],
                false => &audio[index.min(audio.len() - 1)..][..1],
            };
            let weight = weight * track.mix.factor(index, channels);
            sources
                .iter()
                .for_each(|source| add(out, source, 0, weight));
        }
    }
    warped(mixed, tracks, (start, rate))
}

/// `audio` from `start` s at `rate` Hz played at the time track's speeds, read linearly.
fn warped(audio: Vec<Vec<f32>>, tracks: &[&Track], (start, rate): (f64, u32)) -> Vec<Vec<f32>> {
    let speeds = tracks.iter().find_map(|track| track.speed.as_deref());
    let Some(points) = speeds.filter(|points| !points.is_empty()) else {
        return audio;
    };
    let (rate, last) = (f64::from(rate), audio[0].len() as f64 - 1.0);
    let step =
        |at: &f64| Some(at + crate::model::clip::level(points, start + at / rate, 100.0) / 100.0);
    let places: Vec<f64> = std::iter::successors(Some(0.0), step)
        .take_while(|at| *at < last)
        .collect();
    let read = |channel: &Vec<f32>| {
        let sample = |at: &f64| {
            let (index, share) = (*at as usize, at.fract() as f32);
            channel[index] + (channel[index + 1] - channel[index]) * share
        };
        places.iter().map(sample).collect()
    };
    audio.iter().map(read).collect()
}

/// How many channels a mix of `tracks` needs: 1 when every track is mono and panned to the
/// centre, and 2 otherwise.
pub fn channels_needed<'a>(mut tracks: impl Iterator<Item = &'a Track>) -> usize {
    let mono = |track: &Track| track.channels == 1 && !track.mix.panned();
    1 + usize::from(!tracks.all(mono))
}

/// What playback sends of the time from `start` to `end` s: the stereo mix of the heard tracks the
/// transport sends, and the pre-roll of a recording that punches in, at `rate` Hz through the
/// real-time sample rate converter, as fast as the transport plays, faded in and out at its ends
/// while Micro-fades is on.
pub fn played(project: &Project, (start, end): (f64, f64), rate: u32) -> Vec<Vec<f32>> {
    let heard = sent_tracks(project);
    let taps = project.preferences.taps("realTimeSampleRateConverter");
    let mut audio = mix(&heard, (start, end), (rate, 2), taps);
    add_pre_roll(project, &mut audio, (start, end), (rate, taps));
    let speed = project.transport.rate;
    if speed != 1.0 {
        audio = super::resample::resample(&audio, 1.0 / speed);
    }
    if project.preferences.checked("microFades") {
        audio
            .iter_mut()
            .for_each(|channel| micro_fade(channel, rate));
    }
    audio
}

/// The heard tracks the transport sends to the playback device, but the track a recording punches
/// in on, which plays only as its pre-roll.
fn sent_tracks(project: &Project) -> Vec<&Track> {
    let (tracks, sends) = (&project.tracks, project.transport.sends);
    let punched = project.pre_roll().map(|(track, _)| track);
    let heard = audible(tracks);
    let sends = |index: usize| sends.includes(index) && Some(index) != punched;
    let sent = |(index, track): &(usize, &Track)| sends(*index) && heard(track);
    let tracks = tracks.iter().enumerate().filter(sent);
    tracks.map(|(_, track)| track).collect()
}

/// Adds to `audio`, the mix from `start` to `end` s at `rate` Hz, the pre-roll of a recording
/// that punches in: its track while heard, up to where the recording starts, resampled through a
/// filter `taps` samples wide.
fn add_pre_roll(
    project: &Project,
    audio: &mut [Vec<f32>],
    (start, end): (f64, f64),
    (rate, taps): (u32, f64),
) {
    let Some((index, punch)) = project.pre_roll() else {
        return;
    };
    let heard = audible(&project.tracks);
    let Some(track) = project.tracks.get(index).filter(heard) else {
        return;
    };
    let rolled = mix(&[track], (start, end.min(punch)), (rate, 2), taps);
    for (out, samples) in audio.iter_mut().zip(&rolled) {
        add(out, samples, 0, 1.0);
    }
}

/// Fades `samples` at `rate` Hz in over their first MICRO_FADE seconds and out over their last.
fn micro_fade(samples: &mut [f32], rate: u32) {
    let length = samples.len();
    let frames = ((MICRO_FADE * f64::from(rate)) as usize).min(length / 2);
    for at in 0..frames {
        let gain = at as f32 / frames as f32;
        samples[at] *= gain;
        samples[length - 1 - at] *= gain;
    }
}

/// A track's samples from `start` to `end` s at its own rate, one list per channel, silent where
/// it has no clip.
fn render(track: &Track, start: f64, end: f64) -> Vec<Vec<f32>> {
    let rate = track.rate();
    let first = (start * rate).round() as i64;
    let frames = ((end - start) * rate).round() as usize;
    let mut audio = vec![vec![0.0; frames]; track.channels];
    for clip in &track.clips {
        let offset = (clip.start * rate).round() as i64 - first;
        for (out, samples) in audio.iter_mut().zip(clip.enveloped(rate).iter()) {
            add(out, samples, offset, 1.0);
        }
    }
    audio
}

/// Adds `samples`, scaled by `weight`, to `out` from its frame `offset` on; what falls outside
/// `out` is left out.
fn add(out: &mut [f32], samples: &[f32], offset: i64, weight: f32) {
    let skipped = samples.iter().skip(offset.min(0).unsigned_abs() as usize);
    for (target, sample) in out.iter_mut().skip(offset.max(0) as usize).zip(skipped) {
        *target += sample * weight;
    }
}

/// `samples` at `from` Hz resampled to `to` Hz through a windowed-sinc filter `taps` samples of
/// the lower rate wide on each side, which also removes the frequencies the lower rate cannot hold.
pub fn resample(samples: &[f32], (from, to): (u32, u32), taps: f64) -> Vec<f32> {
    if from == to {
        return samples.to_vec();
    }
    let step = f64::from(from) / f64::from(to);
    let frames = (samples.len() as f64 / step).round() as usize;
    // Frames `period` apart sit alike between source samples, so share a filter.
    let common = gcd(from, to);
    let (period, advance) = ((to / common) as usize, (from / common) as usize);
    let stretch = step.max(1.0);
    let phase = |frame: usize| filter(frame as f64 * step, stretch, taps);
    let filters: Vec<_> = (0..period.min(PHASES)).map(phase).collect();
    let at = |frame: usize| match filters.get(frame % period) {
        Some((first, weights)) => {
            weighted(samples, first + (frame / period * advance) as i64, weights)
        }
        None => {
            let (first, weights) = phase(frame);
            weighted(samples, first, &weights)
        }
    };
    (0..frames).map(at).collect()
}

/// The most filters `resample` keeps.
const PHASES: usize = 4096;

/// Filter (first index, weights) at `at`, `taps` wide on each side, with the frequencies above
/// half the source rate divided by `stretch` filtered out.
fn filter(at: f64, stretch: f64, taps: f64) -> (i64, Vec<f64>) {
    let width = taps * stretch;
    let first = (at - width).ceil() as i64;
    let weight = |index: i64| {
        let distance = (at - index as f64) / stretch;
        let window = 0.5 + 0.5 * (PI * distance / taps).cos();
        sinc(distance) * window / stretch
    };
    (
        first,
        (first..=(at + width).floor() as i64).map(weight).collect(),
    )
}

/// Weighted sum of `samples` from index `first` on, skipping indices outside them.
fn weighted(samples: &[f32], first: i64, weights: &[f64]) -> f32 {
    let sample = |index: i64| Some(f64::from(*samples.get(usize::try_from(index).ok()?)?));
    let terms = weights.iter().zip(first..);
    terms
        .filter_map(|(weight, index)| Some(weight * sample(index)?))
        .sum::<f64>() as f32
}

fn gcd(a: u32, b: u32) -> u32 {
    if b == 0 { a } else { gcd(b, a % b) }
}

fn sinc(x: f64) -> f64 {
    if x == 0.0 {
        1.0
    } else {
        (PI * x).sin() / (PI * x)
    }
}
