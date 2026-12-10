use super::COMMANDS;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::signal::{RATE, session, sines};

/// A second of a 440 Hz tone peaking at 0.5, as tone.wav holds, all of it selected.
fn tone() -> Session {
    let samples: Vec<f32> = sines(&[440.0]).iter().map(|sine| 2.0 * sine).collect();
    session(&COMMANDS, &samples)
}

/// What Measure RMS resolves with: its levels and its message.
fn measured(session: &mut Session) -> (Vec<f64>, String) {
    let result = session.run("analyze.measure-rms", &Json::Null);
    let result = result.unwrap_or(Json::Null);
    let levels = result.get("rms").map_or(&[][..], Json::as_array);
    let levels = levels.iter().filter_map(Json::as_f64).collect();
    let message = result.get("message").and_then(Json::as_str);
    (levels, message.unwrap_or_default().to_string())
}

#[test]
fn a_mono_tone_reads_its_level_in_the_message_and_stays_unchanged() {
    let mut session = tone();
    let before = session.project.clone();
    let (levels, message) = measured(&mut session);
    assert_eq!(message, "Mono -9.03 dB");
    assert!((levels[0] + 9.03).abs() < 0.01, "{levels:?}");
    assert_eq!(session.project, before);
}

#[test]
fn a_stereo_track_reads_left_right_and_both_channels() {
    let mut session = tone();
    let left = session.project.tracks[0].clips[0].channels[0].clone();
    let right = left.iter().map(|sample| sample / 2.0).collect();
    let mut stereo = Track::new("stereo", RATE as u32, vec![left, right]);
    stereo.selected = true;
    session.project.tracks = vec![stereo];
    let (levels, message) = measured(&mut session);
    assert_eq!(message, "Left -9.03 dB, Right -15.05 dB, Stereo -11.07 dB");
    assert_eq!(levels.len(), 3);
}

#[test]
fn time_past_the_clips_counts_as_silence() {
    let mut session = tone();
    session.project.selection.end = 2.0;
    assert_eq!(measured(&mut session).1, "Mono -12.04 dB");
}

#[test]
fn without_audio_selected_it_asks_for_a_selection() {
    let mut session = tone();
    session.project.selection.end = 0.0;
    let problem = session.run("analyze.measure-rms", &Json::Null);
    let problem = problem.err().unwrap_or_default();
    assert!(
        problem.starts_with("Select the audio for Measure RMS"),
        "{problem}"
    );
}
