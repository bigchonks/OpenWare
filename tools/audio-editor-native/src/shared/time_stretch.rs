//! Changing how long audio lasts while keeping its pitch, and its pitch while keeping how long it
//! lasts, by overlapping frames of it where they continue each other best (WSOLA).

use crate::shared::resample::resample;
use std::f32::consts::TAU;

/// How far from its place in time a frame may start, in samples, to continue the one before.
const SEEK: usize = 512;

/// How many of the starts within SEEK the quicker stretching looks at: one in this many.
const QUICK_STEP: usize = 4;

/// The frames audio is stretched in: how long they are and how many of the starts within SEEK
/// are looked at, one in `step`.
#[derive(Clone, Copy)]
pub struct Grain {
    /// The length of the frames overlapped, in samples; they start half a frame apart in the
    /// output.
    frame: usize,
    step: usize,
}

impl Grain {
    /// Frames for music: long enough to hold a low note, looking at every start while `fine`,
    /// slower and smoother, and otherwise at one in QUICK_STEP.
    pub fn music(fine: bool) -> Grain {
        let step = if fine { 1 } else { QUICK_STEP };
        Grain { frame: 2048, step }
    }

    /// Frames for speech: shorter, as a voice's pitch changes faster than a note's, looking at
    /// every start.
    pub fn voice() -> Grain {
        Grain {
            frame: 1024,
            step: 1,
        }
    }

    fn hop(self) -> usize {
        self.frame / 2
    }
}

/// `audio` made `length` frames long keeping its pitch. Each frame of the output starts within
/// SEEK of its place in `audio` where it best continues the frame before, judged on the channels
/// mixed so they stay together: `fine` looks at every start there, slower and smoother, and
/// otherwise at one in QUICK_STEP.
pub fn stretch(audio: &[Vec<f32>], length: usize, fine: bool) -> Vec<Vec<f32>> {
    stretch_in(audio, length, Grain::music(fine))
}

/// `audio` made `length` frames long keeping its pitch, stretched in frames of `grain`.
pub fn stretch_in(audio: &[Vec<f32>], length: usize, grain: Grain) -> Vec<Vec<f32>> {
    let starts = starts(&mixed(audio), length, grain);
    let window: Vec<f32> = (0..grain.frame).map(|at| hann(at, grain.frame)).collect();
    let each = audio.iter();
    each.map(|samples| overlapped(samples, &starts, &window, length))
        .collect()
}

/// `audio` with its pitch raised `factor` times, below 1 to lower it, keeping its length: it is
/// stretched to `factor` times as long, then read that many times as fast.
pub fn shift_pitch(audio: &[Vec<f32>], factor: f64, fine: bool) -> Vec<Vec<f32>> {
    let frames = audio.first().map_or(0, Vec::len);
    reshaped(audio, (frames, factor), Grain::music(fine))
}

/// `audio` made `length` frames long with its pitch raised `factor` times, stretched in frames of
/// `grain`: it is stretched to `factor` times that length, then read that many times as fast.
pub fn reshaped(audio: &[Vec<f32>], (length, factor): (usize, f64), grain: Grain) -> Vec<Vec<f32>> {
    if factor == 1.0 {
        return stretch_in(audio, length, grain);
    }
    let longer = (length as f64 * factor).round().max(1.0) as usize;
    resample(
        &stretch_in(audio, longer, grain),
        length as f64 / longer as f64,
    )
}

/// The weight of the sample at `index` of a frame `frame` samples long in a Hann window, whose
/// halves add up to 1 half a frame apart.
fn hann(index: usize, frame: usize) -> f32 {
    0.5 - 0.5 * (TAU * index as f32 / frame as f32).cos()
}

/// The sum of `audio`'s channels.
fn mixed(audio: &[Vec<f32>]) -> Vec<f32> {
    let frames = audio.first().map_or(0, Vec::len);
    audio.iter().fold(vec![0.0; frames], |mut sum, samples| {
        let pairs = sum.iter_mut().zip(samples);
        pairs.for_each(|(total, sample)| *total += sample);
        sum
    })
}

/// Where in `guide` each frame of a `length` frames long output starts, looking for the start
/// that best continues the frame before as `grain` says.
fn starts(guide: &[f32], length: usize, grain: Grain) -> Vec<usize> {
    let scale = guide.len() as f64 / length as f64;
    let hop = grain.hop();
    let mut from = 0;
    let place = |at: usize| {
        let start = from;
        let nominal = ((at + hop) as f64 * scale).round() as usize;
        from = best_start(guide, (start + hop, nominal), grain);
        start
    };
    (0..length).step_by(hop).map(place).collect()
}

/// The start within SEEK of `nominal`, one in the step of `grain`, whose half frame is most like
/// the half frame of `guide` at `natural`, where the frame before goes on; `nominal` itself on a
/// tie.
fn best_start(guide: &[f32], (natural, nominal): (usize, usize), grain: Grain) -> usize {
    let score = |start: usize| likeness(guide, (natural, start), grain.hop());
    let starts = (nominal.saturating_sub(SEEK)..=nominal + SEEK).step_by(grain.step);
    let best = starts.fold((nominal, score(nominal)), |best, start| {
        let likeness = score(start);
        if likeness > best.1 {
            (start, likeness)
        } else {
            best
        }
    });
    best.0
}

/// How alike the stretches of `guide` `hop` samples long at `a` and `b` are: the sum of their
/// products, silent past its end.
fn likeness(guide: &[f32], (a, b): (usize, usize), hop: usize) -> f32 {
    let half = |at: usize| guide.get(at..).unwrap_or_default().iter().take(hop);
    half(a).zip(half(b)).map(|(one, other)| one * other).sum()
}

/// The frames of `samples` at `starts`, weighted by `window` and overlapped half a frame apart
/// into `length` samples, each divided by the weight it got.
fn overlapped(samples: &[f32], starts: &[usize], window: &[f32], length: usize) -> Vec<f32> {
    let (frame, hop) = (window.len(), window.len() / 2);
    let (mut sum, mut weight) = (vec![0.0; length + frame], vec![0.0; length + frame]);
    for (index, start) in starts.iter().enumerate() {
        let part = samples.get(*start..).unwrap_or_default();
        for (at, share) in window.iter().enumerate() {
            let sample = part.get(at).copied().unwrap_or_default();
            sum[index * hop + at] += sample * share;
            weight[index * hop + at] += share;
        }
    }
    let divided = sum.iter().zip(&weight).take(length);
    divided
        .map(|(sum, weight)| if *weight > 0.0 { sum / weight } else { 0.0 })
        .collect()
}
