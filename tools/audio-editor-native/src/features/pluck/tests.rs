use super::{COMMANDS, PLUCK};
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::signal::{frequency, rms};

/// The one channel of the track a Pluck generated with `args` in an empty project makes.
fn plucked(args: &str) -> Vec<f32> {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let answer = session.run("generate.pluck", &Json::parse(args).unwrap_or(Json::Null));
    assert_eq!(answer, Ok(Json::Null));
    let track = &session.project.tracks[0];
    assert_eq!(track.name, "Pluck");
    track.clips[0].channels[0].clone()
}

#[test]
fn the_dialog_offers_a_midi_pitch_and_a_fade_out_type() {
    let labels: Vec<&str> = PLUCK.fields.iter().map(|field| field.label).collect();
    assert_eq!(labels, ["Pluck MIDI pitch", "Fade-out type", "Duration"]);
    let expected = r#"{"pluckMidiPitch":60,"fadeOutType":"abrupt","duration":0}"#;
    assert_eq!(
        PLUCK.defaults(),
        Json::parse(expected).unwrap_or(Json::Null)
    );
}

#[test]
fn the_default_pluck_is_middle_c_and_dies_away() {
    let note = plucked(r#"{"duration": 1}"#);
    let quarter = note.len() / 4;
    let middle = &note[quarter..3 * quarter];
    assert!(
        (frequency(middle) - 261.6).abs() < 3.0,
        "{}",
        frequency(middle)
    );
    let tenth = note.len() / 10;
    let fall = rms(&note[..tenth]) - rms(&note[note.len() - tenth..]);
    assert!(fall > 6.0, "{fall}");
}

#[test]
fn a_gradual_fade_out_ends_quieter_and_the_pitch_follows_the_midi_number() {
    let tail = |note: &[f32]| rms(&note[note.len() - note.len() / 10..]);
    let abrupt = plucked(r#"{"duration": 1, "pluckMidiPitch": 69}"#);
    let gradual = plucked(r#"{"duration": 1, "pluckMidiPitch": 69, "fadeOutType": "gradual"}"#);
    assert!(tail(&gradual) < tail(&abrupt) - 10.0);
    let first_half = &abrupt[..abrupt.len() / 2];
    assert!(
        (frequency(first_half) - 440.0).abs() < 6.0,
        "{}",
        frequency(first_half)
    );
}
