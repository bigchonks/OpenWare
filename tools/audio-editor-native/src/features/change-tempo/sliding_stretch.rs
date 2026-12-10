//! Sliding Stretch (audio.sliding-stretch).

use crate::model::effect::{Effect, Field, Process, number, set};
use crate::model::{process::Audio, project::Project};
use crate::shared::{json::Json, resample::resample, time_stretch::stretch};

/// Piece length, s.
const PIECE: f64 = 0.2;
/// Extra context frames per piece.
const OVERLAP: usize = 4096;

/// (semitones, percent) pitch field pairs.
const PITCHES: [(&str, &str); 2] = [
    ("initialPitchShift", "initialPitchShiftPercent"),
    ("finalPitchShift", "finalPitchShiftPercent"),
];

const fn semitones(arg: &'static str, label: &'static str) -> Field {
    Field::number(arg, label, (-12.0, 12.0)).plain()
}

const fn percent(arg: &'static str, label: &'static str) -> Field {
    Field::number(arg, label, (-50.0, 100.0)).following()
}

pub const SLIDING_STRETCH: Effect = Effect {
    fields: &[
        Field::number(
            "initialTempoChange",
            "Initial Tempo Change (%)",
            (-90.0, 500.0),
        ),
        Field::number("finalTempoChange", "Final Tempo Change (%)", (-90.0, 500.0)),
        semitones("initialPitchShift", "Initial Pitch Shift (semitones)"),
        percent("initialPitchShiftPercent", "Initial Pitch Shift (%)"),
        semitones("finalPitchShift", "Final Pitch Shift (semitones)"),
        percent("finalPitchShiftPercent", "Final Pitch Shift (%)"),
    ],
    follow,
    ..Effect::immediate(
        "Sliding Stretch",
        "effect.sliding-stretch",
        "Pitch and Tempo",
        Process::Reshape(slide),
    )
};

/// Syncs the pitch field paired with `typed`.
fn follow(_: &Project, settings: &mut Json, typed: &str) {
    let Some(&(shift, percent)) = PITCHES.iter().find(|(a, b)| typed == *a || typed == *b) else {
        return;
    };
    if typed == percent {
        let semitones = 12.0 * (1.0 + number(settings, percent) / 100.0).log2();
        set(settings, shift, Json::Number(semitones));
    }
    let factor = 2f64.powf(number(settings, shift) / 12.0);
    set(settings, percent, Json::Number((factor - 1.0) * 100.0));
}

/// Joins pieces stretched at their middle's tempo and pitch.
fn slide(audio: Audio, settings: &Json, rate: f64) -> Audio {
    let frames = audio.first().map_or(0, Vec::len);
    let step = (PIECE * rate).round().max(1.0) as usize;
    let count = frames.div_ceil(step).max(1);
    let mut slid = vec![Vec::new(); audio.len()];
    for index in 0..count {
        let share = (index as f64 + 0.5) / count as f64;
        let span = (index * step, frames.min((index + 1) * step));
        let piece = stretched(&audio, span, sliding(settings, share));
        slid.iter_mut().zip(piece).for_each(|(to, x)| to.extend(x));
    }
    slid
}

/// Tempo, pitch multiples at `share` of the slide.
fn sliding(settings: &Json, share: f64) -> (f64, f64) {
    let at = |initial: &str, last: &str| {
        let from = number(settings, initial);
        from + (number(settings, last) - from) * share
    };
    let tempo = 1.0 + at("initialTempoChange", "finalTempoChange") / 100.0;
    let pitch = 2f64.powf(at("initialPitchShift", "finalPitchShift") / 12.0);
    (tempo, pitch)
}

fn stretched(audio: &Audio, (first, end): (usize, usize), (tempo, pitch): (f64, f64)) -> Audio {
    let context: Audio = audio
        .iter()
        .map(|samples| samples[first..samples.len().min(end + OVERLAP)].to_vec())
        .collect();
    let frames = context.first().map_or(0, Vec::len) as f64;
    let length = (frames / tempo).round().max(1.0);
    let longer = (length * pitch).round().max(1.0);
    let mut piece = resample(&stretch(&context, longer as usize, false), length / longer);
    let kept = ((end - first) as f64 / tempo).round() as usize;
    piece.iter_mut().for_each(|samples| samples.truncate(kept));
    piece
}
