//! Amplify, which changes the level of the selected audio by a gain in dB.

use crate::model::effect::{Effect, Field, Part, Process, checked, number, set};
use crate::model::project::Project;
use crate::shared::json::Json::{self, Number};

/// The gain Amplification (dB) allows, in dB either way.
const MOST: f64 = 50.0;

pub const AMPLIFY: Effect = Effect {
    name: "Amplify",
    command: "effect.amplify",
    group: "Volume and Compression",
    fields: &[
        Field::number("amplification", "Amplification (dB)", (-MOST, MOST)),
        Field::number(
            "newPeakAmplitude",
            "New Peak Amplitude (dB)",
            (-145.0, MOST),
        )
        .following(),
        Field::switch("allowClipping", "Allow clipping"),
    ],
    opening,
    follow,
    refuses,
    enables: |_, _| true,
    process: Process::Samples(process),
    note: None,
    steps: &[],
    unready: |_| None,
    reports: |_, _| None,
    factory: Vec::new,
};

/// The peak of the selected audio of the selected tracks in dB, or -145 dB for silence.
fn peak_db(project: &Project) -> f64 {
    let (start, end) = (project.selection.start, project.selection.end);
    let selected = project.tracks.iter().filter(|track| track.selected);
    let clips = selected.flat_map(|track| track.copy(start, end).clips);
    let samples = clips.flat_map(|clip| clip.channels).flatten();
    let peak = samples.fold(0.0_f32, |peak, sample| peak.max(sample.abs()));
    (20.0 * f64::from(peak).log10()).max(-145.0)
}

/// Opens with the gain that brings the selection's peak to 0 dB.
fn opening(project: &Project, settings: &mut Json) {
    let gain = (-peak_db(project)).clamp(-MOST, MOST);
    set(settings, "amplification", Number(gain));
    follow(project, settings, "amplification");
}

/// Keeps Amplification (dB) and New Peak Amplitude (dB) in step: the new peak is the selection's
/// peak raised by the gain.
fn follow(project: &Project, settings: &mut Json, typed: &str) {
    let peak = peak_db(project);
    let gain = match typed {
        "amplification" => number(settings, typed),
        "newPeakAmplitude" => (number(settings, typed) - peak).clamp(-MOST, MOST),
        _ => return,
    };
    set(settings, "amplification", Number(gain));
    set(settings, "newPeakAmplitude", Number(peak + gain));
}

/// Apply is disabled while the new peak would be above 0 dB, unless Allow clipping is checked.
fn refuses(project: &Project, settings: &Json) -> Option<String> {
    let peak = peak_db(project) + number(settings, "amplification");
    let clips = peak > 1e-9 && !checked(settings, "allowClipping");
    let reason = format!("A new peak of {peak:+.2} dB clips: check Allow clipping to apply it.");
    clips.then_some(reason)
}

fn process(samples: &mut [f32], settings: &Json, _: Part) {
    let gain = 10_f64.powf(number(settings, "amplification") / 20.0) as f32;
    samples.iter_mut().for_each(|sample| *sample *= gain);
}
