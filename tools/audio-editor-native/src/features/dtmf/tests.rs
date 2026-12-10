use super::{COMMANDS, DTMF, key_tones};
use crate::model::project::Project;
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::signal::{RATE, component, peak};

/// The sound DTMF Tones generates with `args` on a new track of an empty project.
fn dialled(args: &str) -> Vec<f32> {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let args = Json::parse(args).unwrap_or(Json::Null);
    assert_eq!(session.run("generate.dtmf-tones", &args), Ok(Json::Null));
    let track = &session.project.tracks[0];
    assert_eq!(track.clips[0].name, "DTMF Tones");
    track.clips[0].channels[0].clone()
}

#[test]
fn keys_dial_their_row_and_column_tones_and_letters_dial_as_on_a_phone() {
    assert_eq!(key_tones('1'), Some((697.0, 1209.0)));
    assert_eq!(key_tones('#'), Some((941.0, 1477.0)));
    assert_eq!(key_tones('a'), Some((697.0, 1633.0)));
    assert_eq!(key_tones('e'), key_tones('3'));
    assert_eq!(key_tones('Z'), key_tones('9'));
    assert_eq!(key_tones('-'), None);
}

#[test]
fn one_key_at_a_full_duty_cycle_holds_both_its_tones_equally() {
    let tone = dialled(r#"{"dtmfSequence": "1", "dutyCycle": 100, "duration": 1}"#);
    assert_eq!(tone.len(), RATE as usize);
    let (low, high) = (component(&tone, 697.0), component(&tone, 1209.0));
    assert!((low - high).abs() < 0.5, "{low} {high}");
    assert!(component(&tone, 941.0) < low - 20.0);
    assert!(peak(&tone) <= 0.8);
}

#[test]
fn the_duty_cycle_leaves_silence_between_keys_as_the_dialog_says() {
    let args = r#"{"dtmfSequence": "12", "dutyCycle": 50, "duration": 1.5}"#;
    let tones = dialled(args);
    let half = RATE as usize / 2;
    assert!(
        tones[half + 10..2 * half - 10]
            .iter()
            .all(|sample| *sample == 0.0)
    );
    assert!(peak(&tones[2 * half..]) > 0.5);
    let settings = DTMF.settings(
        &Project::default(),
        None,
        &Json::parse(args).unwrap_or(Json::Null),
    );
    let note = DTMF.note.map(|note| note(&Project::default(), &settings));
    let expected = "Tone duration: 0.500 s, Silence duration: 0.500 s";
    assert_eq!(note.as_deref(), Some(expected));
}
