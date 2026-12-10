//! DTMF Tones, which dials a sequence of telephone keys: each key's two tones for the duty
//! cycle's share of its slot, then silence before the next key (audio.dtmf).

#[cfg(test)]
mod tests;

use crate::model::generator::{AMPLITUDE, Command, DURATION, Effect, Field, Json, number};
use crate::model::project::Project;
use openware_native::text::t_with;
use std::f64::consts::TAU;

/// DTMF Tones, in the Generate menu; its dialog, which shows how long each tone and silence
/// lasts, generates it.
pub const DTMF: Effect = Effect {
    note: Some(lengths_note),
    ..Effect::generator(
        "DTMF Tones",
        "generate.dtmf-tones",
        &[
            Field::text("dtmfSequence", "DTMF sequence", "audacity"),
            AMPLITUDE,
            Field::number("dutyCycle", "Duty cycle (%)", (0.0, 100.0)).at(55.0),
            DURATION,
        ],
        dtmf,
    )
};

pub const COMMANDS: [Command; 1] = [Command::applies(&DTMF)];

/// The keypad's keys by row.
const KEYPAD: [&str; 4] = ["123A", "456B", "789C", "*0#D"];

/// The lower tone of each row of the keypad, in Hz.
const ROW_TONES: [f64; 4] = [697.0, 770.0, 852.0, 941.0];

/// The higher tone of each column of the keypad, in Hz.
const COLUMN_TONES: [f64; 4] = [1209.0, 1336.0, 1477.0, 1633.0];

/// The letters on the keys 2 to 9 of a phone keypad.
const LETTERS: [&str; 8] = ["abc", "def", "ghi", "jkl", "mno", "pqrs", "tuv", "wxyz"];

/// The two tones of a key of a DTMF sequence, a letter other than A to D dialling as on a phone
/// keypad; None for a character that dials nothing.
fn key_tones(character: char) -> Option<(f64, f64)> {
    let lower = character.to_ascii_lowercase();
    let letter = LETTERS.iter().position(|letters| letters.contains(lower));
    let key = match letter {
        Some(index) if !"abcd".contains(lower) => char::from(b'2' + index as u8),
        _ => character.to_ascii_uppercase(),
    };
    let row = KEYPAD.iter().position(|keys| keys.contains(key))?;
    let column = KEYPAD[row].find(key)?;
    Some((ROW_TONES[row], COLUMN_TONES[column]))
}

/// The tones of each key the sequence dials, in order.
fn keys(settings: &Json) -> Vec<(f64, f64)> {
    let sequence = settings.get("dtmfSequence").and_then(Json::as_str);
    sequence
        .unwrap_or_default()
        .chars()
        .filter_map(key_tones)
        .collect()
}

/// How long each key's slot is when `count` keys fill `length` at the duty cycle `duty`, from 0
/// to 1: every key has a slot but the last, which ends with its tone.
fn slot(count: usize, duty: f64, length: f64) -> f64 {
    length / (count as f64 - 1.0 + duty)
}

/// `frames` samples at `rate` of the sequence the settings dial, the two tones of a key together
/// peaking at Amplitude.
fn dtmf(settings: &Json, frames: usize, rate: f64) -> Vec<f32> {
    let (keys, duty) = (keys(settings), number(settings, "dutyCycle") / 100.0);
    if keys.is_empty() || duty <= 0.0 {
        return vec![0.0; frames];
    }
    let slot = slot(keys.len(), duty, frames as f64);
    let level = number(settings, AMPLITUDE.arg) / 2.0;
    let sample = |frame: usize| {
        let key = (frame as f64 / slot).floor();
        let into = frame as f64 - key * slot;
        let tones = keys.get(key as usize).filter(|_| into < slot * duty);
        let wave = |tone: f64| (TAU * tone * into / rate).sin();
        tones.map_or(0.0, |(low, high)| level * (wave(*low) + wave(*high))) as f32
    };
    (0..frames).map(sample).collect()
}

/// What the dialog shows below the settings: how long each tone and each silence lasts.
fn lengths_note(_: &Project, settings: &Json) -> String {
    let (count, duty) = (keys(settings).len(), number(settings, "dutyCycle") / 100.0);
    let length = number(settings, DURATION.arg);
    let slot = if count == 0 {
        0.0
    } else {
        slot(count, duty, length)
    };
    let (tone, silence) = (slot * duty, slot * (1.0 - duty));
    let (tone, silence) = (format!("{tone:.3}"), format!("{silence:.3}"));
    t_with(
        "Tone duration: {tone} s, Silence duration: {silence} s",
        &[("tone", &tone), ("silence", &silence)],
    )
}
