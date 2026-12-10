use super::{COMMANDS, TONE};
use crate::model::effect::Kind;
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::signal::{
    RATE, applied, channel, frequency, last_step, peak, rms, session, sines,
};

/// The arguments the JSON `text` gives.
fn args(text: &str) -> Json {
    Json::parse(text).unwrap_or(Json::Null)
}

#[test]
fn the_dialog_shows_waveform_frequency_amplitude_and_duration_and_generates() {
    let labels: Vec<&str> = TONE.fields.iter().map(|field| field.label).collect();
    let names = ["Waveform", "Frequency (Hz)", "Amplitude (0-1)", "Duration"];
    assert_eq!(labels, names);
    assert!(matches!(TONE.fields[3].kind, Kind::Time));
    assert!(TONE.generates());
    let defaults = TONE.defaults();
    let expected = r#"{"waveform":"sine","frequency":440,"amplitude":0.8,"duration":0}"#;
    assert_eq!(defaults, args(expected));
}

#[test]
fn a_tone_replaces_the_selection_and_is_selected() {
    let generated = args(r#"{"frequency": 1000, "amplitude": 0.5}"#);
    let (session, answer) = applied(&COMMANDS, &sines(&[100.0]), "generate.tone", &generated);
    assert_eq!(answer, Ok(Json::Null));
    let samples = channel(&session);
    assert_eq!(samples.len(), RATE as usize);
    assert!((frequency(samples) - 1000.0).abs() < 2.0);
    assert!((peak(samples) - 0.5).abs() < 1e-3);
    assert_eq!(session.project.tracks[0].clips.len(), 1);
    let selection = session.project.selection;
    assert_eq!((selection.start, selection.end), (0.0, 1.0));
    assert_eq!(last_step(&session), Some("Tone"));
    assert_eq!(session.project.effects.last, None);
}

#[test]
fn with_no_track_selected_a_tone_goes_on_a_new_track_at_the_start() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let answer = session.run("generate.tone", &args(r#"{"duration": 2}"#));
    assert_eq!(answer, Ok(Json::Null));
    let track = &session.project.tracks[0];
    assert_eq!((track.name.as_str(), track.selected), ("Tone", true));
    let clip = &track.clips[0];
    assert_eq!((clip.name.as_str(), clip.start), ("Tone", 0.0));
    assert_eq!(clip.frames(), 2 * RATE as usize);
    assert!((peak(&clip.channels[0]) - 0.8).abs() < 1e-3);
    assert!((frequency(&clip.channels[0]) - 440.0).abs() < 2.0);
    assert_eq!(session.project.selection.end, 2.0);
}

#[test]
fn at_the_cursor_a_tone_is_inserted_and_later_audio_moves_right() {
    let mut session = session(&COMMANDS, &sines(&[100.0]));
    (
        session.project.selection.start,
        session.project.selection.end,
    ) = (0.5, 0.5);
    let answer = session.run("generate.tone", &args(r#"{"duration": 1}"#));
    assert_eq!(answer, Ok(Json::Null));
    let track = &session.project.tracks[0];
    assert_eq!((track.clips.len(), track.end()), (1, 2.0));
    let selection = session.project.selection;
    assert_eq!((selection.start, selection.end), (0.5, 1.5));
}

#[test]
fn a_square_wave_peaks_at_its_root_mean_square() {
    let square = args(r#"{"waveform": "square", "amplitude": 0.5}"#);
    let (session, _) = applied(&COMMANDS, &sines(&[100.0]), "generate.tone", &square);
    let samples = channel(&session);
    assert!((rms(samples) - 20.0 * 0.5_f64.log10()).abs() < 0.01);
    assert!((peak(samples) - 0.5).abs() < 1e-6);
    for waveform in ["sawtooth", "square-no-alias", "triangle"] {
        let typed = Json::object([("waveform", waveform.into())]);
        let (session, _) = applied(&COMMANDS, &sines(&[100.0]), "generate.tone", &typed);
        let samples = channel(&session);
        assert!((frequency(samples) - 440.0).abs() < 2.0, "{waveform}");
        assert!(peak(samples) <= 0.8 * 1.2, "{waveform}");
    }
}

#[test]
fn duration_opens_at_the_selection_or_thirty_seconds_and_must_be_above_zero() {
    let mut session = session(&COMMANDS, &sines(&[100.0]));
    (
        session.project.selection.start,
        session.project.selection.end,
    ) = (0.2, 0.7);
    let duration = |session: &Session| {
        let settings = TONE.settings(&session.project, None, &Json::Null);
        settings.get("duration").and_then(Json::as_f64)
    };
    assert!((duration(&session).unwrap_or_default() - 0.5).abs() < 1e-9);
    session.project.selection.end = 0.2;
    assert_eq!(duration(&session), Some(30.0));
    let answer = session.run("generate.tone", &args(r#"{"duration": 0}"#));
    assert_eq!(
        answer,
        Err("Choose a Duration above 0 seconds.".to_string())
    );
    assert_eq!(session.project.tracks[0].end(), 1.0);
}
