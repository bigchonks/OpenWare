//! What the features' unit tests share to check how an effect changes audio: sines on a selected
//! track of a session, and the level of one frequency's component before and after.

use crate::model::project::Track;
use crate::model::session::{Command, Session};
use crate::shared::json::Json;
use std::f64::consts::TAU;

/// The rate of the tracks the tests make, in Hz.
pub const RATE: f64 = 44_100.0;

/// A second at RATE of sines at `frequencies`, each peaking at 0.25, as chord.wav holds 100 Hz
/// and 5,000 Hz.
pub fn sines(frequencies: &[f64]) -> Vec<f32> {
    let sample = |frame: u32| {
        let time = f64::from(frame) / RATE;
        let each = frequencies
            .iter()
            .map(|frequency| (TAU * frequency * time).sin());
        (0.25 * each.sum::<f64>()) as f32
    };
    (0..RATE as u32).map(sample).collect()
}

/// A session of `commands` with one track holding `samples`, selected from 0 to 1 s.
pub fn session(commands: &[Command], samples: &[f32]) -> Session {
    let mut session = Session::new(commands.to_vec(), None);
    let mut track = Track::new("chord", RATE as u32, vec![samples.to_vec()]);
    (track.selected, session.project.selection.end) = (true, 1.0);
    session.project.tracks.push(track);
    session
}

/// A session as `session` makes it after running `command` with `args`, and what it answered.
pub fn applied(
    commands: &[Command],
    samples: &[f32],
    command: &str,
    args: &Json,
) -> (Session, Result<Json, String>) {
    let mut session = session(commands, samples);
    let answer = session.run(command, args);
    (session, answer)
}

/// The first channel of the first clip of the session's first track.
pub fn channel(session: &Session) -> &[f32] {
    &session.project.tracks[0].clips[0].channels[0]
}

/// The name of the last step of the session's history.
pub fn last_step(session: &Session) -> Option<&str> {
    let last = session.project.history.steps.last();
    last.map(|step| step.name.as_str())
}

/// The level in dB of the component at `frequency` of `samples` at RATE, over their second half,
/// past where a filter settles.
pub fn component(samples: &[f32], frequency: f64) -> f64 {
    let half = &samples[samples.len() / 2..];
    let (mut sine, mut cosine) = (0.0, 0.0);
    for (frame, sample) in half.iter().enumerate() {
        let phase = TAU * frequency * frame as f64 / RATE;
        sine += f64::from(*sample) * phase.sin();
        cosine += f64::from(*sample) * phase.cos();
    }
    let size = 2.0 * sine.hypot(cosine) / half.len() as f64;
    20.0 * size.log10()
}

/// How much the component at `frequency` changed from `before` to `after`, in dB.
pub fn change(before: &[f32], after: &[f32], frequency: f64) -> f64 {
    component(after, frequency) - component(before, frequency)
}

/// The level in dB of the root mean square of `samples`.
pub fn rms(samples: &[f32]) -> f64 {
    let power: f64 = samples
        .iter()
        .map(|sample| f64::from(*sample).powi(2))
        .sum();
    10.0 * (power / samples.len() as f64).log10()
}

/// The size of the largest of `samples`.
pub fn peak(samples: &[f32]) -> f32 {
    samples
        .iter()
        .fold(0.0, |peak, sample| sample.abs().max(peak))
}

/// How many times a second `samples` at RATE cross from below zero to zero or above.
pub fn frequency(samples: &[f32]) -> f64 {
    let rises = samples
        .windows(2)
        .filter(|pair| pair[0] < 0.0 && pair[1] >= 0.0);
    rises.count() as f64 * RATE / samples.len() as f64
}
