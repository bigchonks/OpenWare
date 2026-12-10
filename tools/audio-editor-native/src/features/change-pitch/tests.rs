use super::found_frequency::found_frequency;
use super::{CHANGE_PITCH, COMMANDS};
use crate::model::effect::number;
use crate::shared::json::Json;
use crate::shared::signal::{RATE, applied, channel, frequency, last_step, session, sines};

/// The dialog's settings on a second of `samples` once `typed` is typed in.
fn dialog(samples: &[f32], typed: &[(&str, Json)]) -> Json {
    let project = session(&COMMANDS, samples).project;
    let typed = Json::object(typed.iter().cloned());
    CHANGE_PITCH.settings(&project, None, &typed)
}

/// The note the setting `arg` shows, such as A.
fn shows<'a>(settings: &'a Json, arg: &str) -> &'a str {
    settings.get(arg).and_then(Json::as_str).unwrap_or_default()
}

/// A second of a 441 Hz sine with its pitch changed by `args`.
fn shifted(args: &[(&str, Json)]) -> Vec<f32> {
    let tone = sines(&[441.0]);
    let args = Json::object(args.iter().cloned());
    let (session, answer) = applied(&COMMANDS, &tone, "effect.change-pitch", &args);
    assert_eq!(answer, Ok(Json::Null));
    assert_eq!(last_step(&session), Some("Change Pitch"));
    channel(&session).to_vec()
}

/// How many times a second the middle half of `samples` rises through zero.
fn middle_frequency(samples: &[f32]) -> f64 {
    frequency(&samples[samples.len() / 4..samples.len() * 3 / 4])
}

#[test]
fn an_octave_up_doubles_the_frequency_and_keeps_the_length() {
    let samples = shifted(&[("semitones", Json::Number(12.0))]);
    assert_eq!(samples.len(), RATE as usize);
    assert!((middle_frequency(&samples) - 882.0).abs() < 8.82);
}

#[test]
fn the_dialog_opens_on_the_pitch_it_finds() {
    let opened = dialog(&sines(&[441.0]), &[]);
    assert_eq!(
        (shows(&opened, "pitchFrom"), shows(&opened, "pitchTo")),
        ("A", "A")
    );
    assert_eq!(number(&opened, "octaveFrom"), 4.0);
    assert!((number(&opened, "frequencyFrom") - 441.0).abs() < 0.5);
    assert_eq!(number(&opened, "semitones"), 0.0);
    let silent = dialog(&[0.0; 44_100], &[]);
    assert_eq!(shows(&silent, "pitchFrom"), "C");
    assert!((number(&silent, "frequencyFrom") - 261.63).abs() < 0.01);
}

#[test]
fn a_frequency_to_change_to_sets_the_change_and_the_note() {
    let typed = dialog(&sines(&[441.0]), &[("frequencyTo", Json::Number(660.0))]);
    let from = number(&typed, "frequencyFrom");
    assert!((number(&typed, "semitones") - 12.0 * (660.0 / from).log2()).abs() < 1e-9);
    assert!((number(&typed, "percentChange") - (660.0 / from - 1.0) * 100.0).abs() < 1e-9);
    assert_eq!(
        (shows(&typed, "pitchTo"), number(&typed, "octaveTo")),
        ("E", 5.0)
    );
    let samples = shifted(&[("frequencyTo", Json::Number(660.0))]);
    assert!((middle_frequency(&samples) - 660.0).abs() < 6.6);
}

#[test]
fn a_note_to_change_to_changes_by_whole_semitones() {
    let note = [
        ("pitchTo", Json::from("C")),
        ("octaveTo", Json::Number(5.0)),
    ];
    let typed = dialog(&sines(&[441.0]), &note);
    assert!((number(&typed, "semitones") - 3.0).abs() < 1e-9);
    let lower = dialog(&sines(&[441.0]), &[("percentChange", Json::Number(-50.0))]);
    assert!((number(&lower, "semitones") + 12.0).abs() < 1e-9);
    assert_eq!(
        (shows(&lower, "pitchTo"), number(&lower, "octaveTo")),
        ("A", 3.0)
    );
    let kept = CHANGE_PITCH.kept(&typed);
    assert!(kept.get("percentChange").is_some() && kept.get("semitones").is_none());
}

#[test]
fn the_found_frequency_lies_between_samples() {
    let found = found_frequency(&sines(&[523.25])[..4096], RATE);
    assert!((found - 523.25).abs() < 0.5);
    assert_eq!(found_frequency(&[0.0; 4096], RATE), 0.0);
}
