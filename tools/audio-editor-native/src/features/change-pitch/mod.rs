//! Change Pitch, which raises or lowers the selection's pitch without changing its tempo
//! (audio.change-pitch).

mod found_frequency;
#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Process, checked, number, set};
use crate::model::project::Project;
use crate::model::session::Command;
use crate::shared::{json::Json, time_stretch::shift_pitch};
use found_frequency::selected_frequency;

/// The notes of an octave from C, as Pitch from and Pitch to show them.
const NOTES: [(&str, &str); 12] = [
    ("C", "C"),
    ("C#", "C#"),
    ("D", "D"),
    ("D#", "D#"),
    ("E", "E"),
    ("F", "F"),
    ("F#", "F#"),
    ("G", "G"),
    ("G#", "G#"),
    ("A", "A"),
    ("A#", "A#"),
    ("B", "B"),
];

/// The lowest and highest changes of pitch, as multiples: Percent Change from -99 to 3000.
const FACTORS: (f64, f64) = (0.01, 31.0);

/// The frequency Frequency (Hz) from shows when the selection has no pitch: middle C.
const MIDDLE_C: f64 = 261.625_565;

const PITCH_FROM: Field = Field::choice("pitchFrom", "Pitch from", &NOTES).following();
const PITCH_TO: Field = Field::choice("pitchTo", "Pitch to", &NOTES).following();

/// An octave beside a note, such as 4 for A4.
const fn octave(arg: &'static str, label: &'static str) -> Field {
    Field::number(arg, label, (-1.0, 10.0)).whole().following()
}

/// Change Pitch, in Effect > Pitch and Tempo; its dialog applies it.
pub const CHANGE_PITCH: Effect = Effect {
    fields: &[
        PITCH_FROM,
        octave("octaveFrom", "Octave from"),
        PITCH_TO,
        octave("octaveTo", "Octave to"),
        Field::number("semitones", "Semitones (half-steps)", (-80.0, 60.0)).following(),
        Field::number("frequencyFrom", "Frequency (Hz) from", (1.0, 1e5)).following(),
        Field::number("frequencyTo", "Frequency (Hz) to", (0.01, 3e6)).following(),
        Field::number("percentChange", "Percent Change", (-99.0, 3000.0)).plain(),
        Field::switch(
            "useHighQualityStretching",
            "Use high quality stretching (slow)",
        ),
    ],
    opening: |project, settings| {
        let found = selected_frequency(project);
        let from = if found > 0.0 { found } else { MIDDLE_C };
        keep_in_step(settings, from, 0.0);
    },
    follow,
    ..Effect::immediate(
        "Change Pitch",
        "effect.change-pitch",
        "Pitch and Tempo",
        Process::Channels(change_pitch),
    )
};

pub const COMMANDS: [Command; 1] = [Command::applies(&CHANGE_PITCH)];

/// Brings the other settings into step with the one `typed`: the note or frequency to change from
/// gives the starting frequency, and the semitones, the percent change, the frequency or the note
/// to change to give the change, a note as a whole number of semitones.
fn follow(_: &Project, settings: &mut Json, typed: &str) {
    let from = match typed {
        "pitchFrom" | "octaveFrom" => frequency(note(settings, PITCH_FROM, "octaveFrom")),
        _ => number(settings, "frequencyFrom"),
    };
    let semitones = match typed {
        "percentChange" => 12.0 * (1.0 + number(settings, typed) / 100.0).log2(),
        "frequencyTo" => 12.0 * (number(settings, typed) / from).log2(),
        "pitchTo" | "octaveTo" => {
            note(settings, PITCH_TO, "octaveTo") - note(settings, PITCH_FROM, "octaveFrom")
        }
        _ => number(settings, "semitones"),
    };
    keep_in_step(settings, from, semitones);
}

/// Sets every setting but the stretching from the frequency to change `from` and the change in
/// `semitones`, kept to the range Percent Change allows.
fn keep_in_step(settings: &mut Json, from: f64, semitones: f64) {
    let factor = 2f64.powf(semitones / 12.0);
    let factor = if factor.is_nan() {
        1.0
    } else {
        factor.clamp(FACTORS.0, FACTORS.1)
    };
    let (pitch_from, octave_from) = note_of(from);
    let (pitch_to, octave_to) = note_of(from * factor);
    let values = [
        ("pitchFrom", PITCH_FROM.option(pitch_from)),
        ("octaveFrom", Json::Number(octave_from)),
        ("pitchTo", PITCH_TO.option(pitch_to)),
        ("octaveTo", Json::Number(octave_to)),
        ("semitones", Json::Number(12.0 * factor.log2())),
        ("frequencyFrom", Json::Number(from)),
        ("frequencyTo", Json::Number(from * factor)),
        ("percentChange", Json::Number((factor - 1.0) * 100.0)),
    ];
    for (arg, value) in values {
        set(settings, arg, value);
    }
}

/// The MIDI note number of the note the combobox `pitch` and the octave `octave` show among
/// `settings`: A4 is 69.
fn note(settings: &Json, pitch: Field, octave: &str) -> f64 {
    let chosen = settings
        .get(pitch.arg)
        .and_then(|value| pitch.option_index(value));
    chosen.unwrap_or_default() as f64 + 12.0 * (number(settings, octave) + 1.0)
}

/// The frequency in Hz of the MIDI note number `note`, A4 at 440 Hz.
fn frequency(note: f64) -> f64 {
    440.0 * 2f64.powf((note - 69.0) / 12.0)
}

/// The note nearest `frequency`, as the index of its option among NOTES and its octave.
fn note_of(frequency: f64) -> (usize, f64) {
    let note = (69.0 + 12.0 * (frequency / 440.0).log2()).round();
    (note.rem_euclid(12.0) as usize, (note / 12.0).floor() - 1.0)
}

/// The selection with its pitch changed by Percent Change, as long as it was.
fn change_pitch(audio: &mut [Vec<f32>], settings: &Json, _: f64) {
    let factor = 1.0 + number(settings, "percentChange") / 100.0;
    let fine = checked(settings, "useHighQualityStretching");
    let shifted = shift_pitch(audio, factor, fine);
    audio.clone_from_slice(&shifted);
}
