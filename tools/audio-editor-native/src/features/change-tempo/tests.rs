use super::{CHANGE_TEMPO, COMMANDS};
use crate::model::effect::number;
use crate::shared::json::Json;
use crate::shared::signal::{RATE, applied, channel, frequency, last_step, session, sines};
use crate::shared::time_stretch::stretch;

/// The numbers `pairs` give as settings.
fn numbers(pairs: &[(&str, f64)]) -> Json {
    Json::object(
        pairs
            .iter()
            .map(|(arg, value)| (*arg, Json::Number(*value))),
    )
}

/// Whether `settings` hold each of `expected` to a thousandth.
fn holds(settings: &Json, expected: &[(&str, f64)]) -> bool {
    let near = |(arg, value): &(&str, f64)| (number(settings, arg) - value).abs() < 1e-3;
    expected.iter().all(near)
}

/// What the dialog shows on a second of a 441 Hz sine with `typed` typed in.
fn shown(typed: &[(&str, f64)]) -> Json {
    let project = session(&COMMANDS, &sines(&[441.0])).project;
    CHANGE_TEMPO.settings(&project, None, &numbers(typed))
}

/// A second of a 441 Hz sine after Change Tempo with `typed`, and where the selection then ends.
fn changed(typed: &[(&str, f64)]) -> (Vec<f32>, f64) {
    let args = numbers(typed);
    let tone = sines(&[441.0]);
    let (session, answer) = applied(&COMMANDS, &tone, "effect.change-tempo", &args);
    assert_eq!(answer, Ok(Json::Null));
    assert_eq!(last_step(&session), Some("Change Tempo"));
    (channel(&session).to_vec(), session.project.selection.end)
}

#[test]
fn doubling_the_tempo_halves_the_length_and_keeps_the_pitch() {
    let (samples, end) = changed(&[("percentChange", 100.0)]);
    assert_eq!(samples.len(), RATE as usize / 2);
    assert_eq!(end, 0.5);
    let middle = &samples[samples.len() / 4..samples.len() * 3 / 4];
    assert!((frequency(middle) - 441.0).abs() < 4.41);
}

#[test]
fn halving_the_beats_per_minute_doubles_the_length_and_keeps_the_pitch() {
    let typed = [("beatsPerMinuteFrom", 120.0), ("beatsPerMinuteTo", 60.0)];
    assert!(holds(
        &shown(&typed),
        &[("percentChange", -50.0), ("lengthTo", 2.0)]
    ));
    let (samples, end) = changed(&typed);
    assert_eq!((samples.len(), end), (2 * RATE as usize, 2.0));
    let middle = &samples[samples.len() / 4..samples.len() * 3 / 4];
    assert!((frequency(middle) - 441.0).abs() < 4.41);
}

#[test]
fn the_settings_keep_in_step_and_within_range() {
    let opened = shown(&[]);
    let at_start = [("percentChange", 0.0), ("beatsPerMinuteFrom", 120.0)];
    assert!(holds(&opened, &at_start));
    assert!(holds(
        &opened,
        &[("beatsPerMinuteTo", 120.0), ("lengthTo", 1.0)]
    ));
    let shorter = shown(&[("lengthTo", 0.8)]);
    assert!(holds(
        &shorter,
        &[("percentChange", 25.0), ("beatsPerMinuteTo", 150.0)]
    ));
    let fastest = shown(&[("lengthTo", 0.0)]);
    assert!(holds(
        &fastest,
        &[("percentChange", 400.0), ("lengthTo", 0.2)]
    ));
    let kept = CHANGE_TEMPO.kept(&opened);
    assert!(kept.get("percentChange").is_some() && kept.get("lengthTo").is_none());
    assert_eq!(CHANGE_TEMPO.group, "Pitch and Tempo");
}

#[test]
fn stretching_keeps_the_channels_of_stereo_audio_together() {
    let left = sines(&[441.0, 1000.0]);
    let right: Vec<f32> = left.iter().map(|sample| sample / 2.0).collect();
    for fine in [false, true] {
        let stretched = stretch(&[left.clone(), right.clone()], 30_000, fine);
        assert_eq!(stretched[0].len(), 30_000);
        let pairs = stretched[0].iter().zip(&stretched[1]);
        assert!(pairs.into_iter().all(|(l, r)| (l / 2.0 - r).abs() < 1e-6));
    }
}
