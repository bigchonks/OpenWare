use super::{CHANGE_SPEED, COMMANDS};
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::signal::{RATE, applied, channel, frequency, session, sines};

/// The settings the dialog shows on a second of audio after typing `typed`.
fn typed(typed: &[(&str, Json)]) -> Json {
    let session = session(&COMMANDS, &sines(&[441.0]));
    let typed = Json::object(typed.iter().cloned());
    CHANGE_SPEED.settings(&session.project, None, &typed)
}

/// The number the setting `arg` of `settings` holds, rounded to four decimals.
fn value(settings: &Json, arg: &str) -> f64 {
    let number = settings.get(arg).and_then(Json::as_f64).unwrap_or(f64::NAN);
    (number * 1e4).round() / 1e4
}

/// A second of a 441 Hz sine after Change Speed and Pitch with `args`.
fn changed(args: &[(&str, Json)]) -> Session {
    let args = Json::object(args.iter().cloned());
    let (session, answer) = applied(&COMMANDS, &sines(&[441.0]), "effect.change-speed", &args);
    assert_eq!(answer, Ok(Json::Null));
    session
}

#[test]
fn doubling_the_speed_halves_the_length_and_doubles_the_frequency() {
    let session = changed(&[("speedMultiplier", Json::Number(2.0))]);
    let samples = channel(&session);
    assert_eq!(samples.len(), RATE as usize / 2);
    assert!((frequency(&samples[100..samples.len() - 100]) - 882.0).abs() < 9.0);
    assert_eq!(session.project.selection.end, 0.5);
    assert_eq!(session.project.tracks[0].clips.len(), 1);
}

#[test]
fn halving_the_speed_doubles_the_length_and_lowers_an_octave() {
    let session = changed(&[("percentChange", Json::Number(-50.0))]);
    let samples = channel(&session);
    assert_eq!(samples.len(), 2 * RATE as usize);
    assert!((frequency(&samples[100..samples.len() - 100]) - 220.5).abs() < 3.0);
}

#[test]
fn record_speeds_give_the_speed_and_every_setting_keeps_in_step() {
    let vinyl = typed(&[
        ("standardVinylRpmFrom", Json::from("33 1/3")),
        ("standardVinylRpmTo", Json::from("45")),
    ]);
    assert_eq!(value(&vinyl, "speedMultiplier"), 1.35);
    assert_eq!(value(&vinyl, "percentChange"), 35.0);
    assert_eq!(value(&vinyl, "newLength"), 0.7407);
    let percent = typed(&[("percentChange", Json::Number(134.0))]);
    assert_eq!(value(&percent, "speedMultiplier"), 2.34);
    assert_eq!(percent.get("standardVinylRpmTo"), Some(&Json::Number(78.0)));
    let length = typed(&[("newLength", Json::Number(0.25))]);
    assert_eq!(value(&length, "speedMultiplier"), 4.0);
    assert_eq!(length.get("standardVinylRpmTo"), Some(&Json::from("n/a")));
}

#[test]
fn the_dialog_opens_at_the_selection_length_and_keeps_the_speed_within_range() {
    let opened = typed(&[]);
    assert_eq!(value(&opened, "speedMultiplier"), 1.0);
    assert_eq!(value(&opened, "newLength"), 1.0);
    assert_eq!(
        opened.get("standardVinylRpmFrom"),
        Some(&Json::from("33 1/3"))
    );
    let fastest = typed(&[("newLength", Json::Number(0.0))]);
    assert_eq!(value(&fastest, "percentChange"), 400.0);
    let kept = CHANGE_SPEED.kept(&opened);
    assert!(kept.get("percentChange").is_some() && kept.get("speedMultiplier").is_none());
    assert_eq!(CHANGE_SPEED.group, "Pitch and Tempo");
}
