use super::COMMANDS;
use crate::model::clip::Clip;
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::signal::{RATE, channel, frequency, last_step, session, sines};

/// A session of a second of 440 Hz in one selected clip, with all of it selected.
fn tone() -> Session {
    session(&COMMANDS, &sines(&[440.0]))
}

/// What `command` answers with the arguments `args` gives as JSON text.
fn answer(session: &mut Session, command: &str, args: &str) -> Result<Json, String> {
    session.run(command, &Json::parse(args).unwrap_or(Json::Null))
}

fn clip(session: &Session) -> &Clip {
    &session.project.tracks[0].clips[0]
}

/// The frequency of the middle half of the session's first clip.
fn middle_frequency(session: &Session) -> f64 {
    let samples = channel(session);
    frequency(&samples[samples.len() / 4..samples.len() * 3 / 4])
}

fn near(actual: f64, expected: f64, share: f64) -> bool {
    (actual - expected).abs() <= expected * share
}

#[test]
fn an_octave_up_keeps_the_length_and_doubles_the_frequency() {
    let mut session = tone();
    assert_eq!(
        answer(&mut session, "clip.pitch-speed", r#"{"semitones":12}"#),
        Ok(Json::Null)
    );
    assert_eq!(clip(&session).frames(), RATE as usize);
    assert!(near(middle_frequency(&session), 880.0, 0.02));
    assert_eq!(clip(&session).stretch.pitch, 12.0);
    assert_eq!(last_step(&session), Some("Pitch and Speed"));
}

#[test]
fn double_speed_halves_the_clip_and_keeps_its_pitch() {
    let mut session = tone();
    assert_eq!(
        answer(&mut session, "clip.pitch-speed", r#"{"speed":200}"#),
        Ok(Json::Null)
    );
    assert_eq!(clip(&session).frames(), RATE as usize / 2);
    assert!(near(middle_frequency(&session), 440.0, 0.05));
}

#[test]
fn pitch_up_three_times_reads_plus_three() {
    let mut session = tone();
    for _ in 0..3 {
        assert_eq!(
            answer(&mut session, "clip.pitch-up", "null"),
            Ok(Json::Null)
        );
    }
    assert_eq!(clip(&session).stretch.pitch, 3.0);
    assert!(near(middle_frequency(&session), 523.25, 0.05));
    assert_eq!(last_step(&session), Some("Pitch Up"));
}

#[test]
fn pitch_down_stops_at_twelve_semitones_down() {
    let mut session = tone();
    answer(&mut session, "clip.pitch-speed", r#"{"semitones":-12}"#).ok();
    assert_eq!(
        answer(&mut session, "clip.pitch-down", "null"),
        Ok(Json::Null)
    );
    assert_eq!(clip(&session).stretch.pitch, -12.0);
}

#[test]
fn render_keeps_the_sound_and_resets_the_change() {
    let mut session = tone();
    answer(&mut session, "clip.pitch-speed", r#"{"semitones":12}"#).ok();
    let changed = channel(&session).to_vec();
    assert_eq!(
        answer(&mut session, "clip.render-pitch-speed", "null"),
        Ok(Json::Null)
    );
    assert_eq!(channel(&session), changed);
    assert!(!clip(&session).stretch.changed());
    assert!(answer(&mut session, "clip.render-pitch-speed", "null").is_err());
}

#[test]
fn bad_settings_change_nothing() {
    let mut session = tone();
    let before = clip(&session).clone();
    let bad = [
        r#"{"semitones":13}"#,
        r#"{"cents":"many"}"#,
        r#"{"speed":0}"#,
        r#"{"speed":1e300}"#,
        r#"{"optimizeForVoice":1}"#,
        r#"{"track":5}"#,
    ];
    for args in bad {
        assert!(
            answer(&mut session, "clip.pitch-speed", args).is_err(),
            "{args}"
        );
    }
    assert_eq!(clip(&session), &before);
}

#[test]
fn a_slower_clip_has_to_fit_before_the_next() {
    let mut session = tone();
    answer(&mut session, "clip.split", "null").ok();
    session.project.tracks[0].split_at(0.5);
    let answer = answer(
        &mut session,
        "clip.pitch-speed",
        r#"{"track":0,"clip":0,"speed":50}"#,
    );
    assert!(answer.is_err());
    assert_eq!(clip(&session).stretch.speed, 100.0);
}

#[test]
fn nothing_selected_rejects() {
    let mut session = tone();
    session.project.tracks[0].selected = false;
    assert!(answer(&mut session, "clip.pitch-up", "null").is_err());
    assert!(answer(&mut session, "clip.pitch-speed", r#"{"semitones":1}"#).is_err());
}
