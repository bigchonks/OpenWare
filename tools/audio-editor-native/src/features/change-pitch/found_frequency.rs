//! Finding the pitch of the selected audio: the frequency of its strongest repeating period, as
//! Change Pitch shows it when its dialog opens.

use crate::model::{process::selected_audio, project::Project};

/// The highest and lowest frequencies looked for, in Hz.
const HIGHEST: f64 = 2000.0;
const LOWEST: f64 = 50.0;

/// How many samples from the middle of the selection are compared.
const SPAN: f64 = 4096.0;

/// The frequency in Hz of the strongest repeating period in the middle of the selected audio of
/// the first selected track, or 0 when there is none.
pub fn selected_frequency(project: &Project) -> f64 {
    let Some(track) = project.tracks.iter().find(|track| track.selected) else {
        return 0.0;
    };
    let (start, end, rate) = (project.selection.start, project.selection.end, track.rate());
    let (middle, half) = ((start + end) / 2.0, SPAN / 2.0 / rate);
    let audio = selected_audio(track, (start.max(middle - half), end.min(middle + half)));
    let first = audio.first().map(Vec::as_slice).unwrap_or_default();
    found_frequency(first, rate)
}

/// The frequency in Hz of the strongest repeating period of `samples` at `rate`, found by
/// autocorrelation with the peak placed between samples, or 0 when there is none.
pub fn found_frequency(samples: &[f32], rate: f64) -> f64 {
    let (shortest, longest) = ((rate / HIGHEST) as usize, (rate / LOWEST).ceil() as usize);
    let scores = correlations(samples, longest);
    let Some(lag) = peak_lag(&scores, shortest, longest) else {
        return 0.0;
    };
    let score = |lag: usize| scores.get(lag).copied().unwrap_or_default();
    let (before, peak, after) = (score(lag.saturating_sub(1)), score(lag), score(lag + 1));
    let offset = (before - after) / (2.0 * (before - 2.0 * peak + after));
    rate / (lag as f64 + if offset.is_finite() { offset } else { 0.0 })
}

/// The average product of `samples` with themselves `lag` samples later, for each lag up to one
/// past `longest`.
fn correlations(samples: &[f32], longest: usize) -> Vec<f64> {
    let score = |lag: usize| {
        let later = samples.get(lag..).unwrap_or_default();
        let products = later.iter().zip(samples).map(|(a, b)| f64::from(a * b));
        products.sum::<f64>() / later.len().max(1) as f64
    };
    (0..longest + 2).map(score).collect()
}

/// The lag of the first peak near the highest among `scores` past where they first fall to 0,
/// looking from `shortest` to `longest`; None when no score there is above 0.
fn peak_lag(scores: &[f64], shortest: usize, longest: usize) -> Option<usize> {
    let score = |lag: usize| scores.get(lag).copied().unwrap_or_default();
    let mut lag = shortest;
    while lag < longest && score(lag) > 0.0 {
        lag += 1;
    }
    let highest = scores
        .get(lag..=longest)?
        .iter()
        .copied()
        .fold(0.0, f64::max);
    if highest <= 0.0 {
        return None;
    }
    while score(lag) < 0.9 * highest {
        lag += 1;
    }
    while score(lag + 1) > score(lag) {
        lag += 1;
    }
    Some(lag)
}
