use super::tests::{clips, ramp, run, tone};
use crate::app::commands;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::signal::{frequency, session, sines};

/// A session of two tracks at 10 Hz, each holding a second of `ramp` in one clip from 0 s.
fn two_tracks() -> Session {
    let mut session = tone(10, ramp(), (0.0, 0.0));
    session
        .project
        .add_track(Track::new("tone", 10, vec![ramp()]));
    session
}

/// The start and end of each clip of the track at `track`.
fn spans(session: &Session, track: usize) -> Vec<(f64, f64)> {
    let track = &session.project.tracks[track];
    let span = |clip: &crate::model::project::Clip| (clip.start, clip.end(track.rate()));
    track.clips.iter().map(span).collect()
}

#[test]
fn move_keeps_the_audio_and_is_one_step() {
    let mut session = tone(10, ramp(), (0.0, 0.0));
    run(
        &mut session,
        &[("clip.move", r#"{"track":0,"clip":0,"by":1}"#)],
    );
    let ramp = ramp();
    assert_eq!(clips(&session, 0), [("tone", 1.0, &ramp[..])]);
    let history = &session.project.history;
    assert_eq!(history.steps[history.current].name, "Move Clip");
}

#[test]
fn move_stops_against_the_clip_in_its_way_and_at_zero() {
    let mut session = tone(10, ramp(), (0.5, 0.5));
    let steps = [
        ("clip.split", "null"),
        ("clip.move", r#"{"track":0,"clip":1,"by":1.5}"#),
        ("clip.move", r#"{"track":0,"clip":1,"by":-1.75}"#),
    ];
    run(&mut session, &steps);
    assert_eq!(spans(&session, 0), [(0.0, 0.5), (0.5, 1.0)]);
    run(
        &mut session,
        &[("clip.move", r#"{"track":0,"clip":0,"by":-2}"#)],
    );
    assert_eq!(spans(&session, 0), [(0.0, 0.5), (0.5, 1.0)]);
}

#[test]
fn move_onto_another_track_lands_beside_its_clip() {
    let mut session = two_tracks();
    let onto = r#"{"track":1,"clip":0,"by":0.5,"onto":0}"#;
    run(&mut session, &[("clip.move", onto)]);
    assert_eq!(spans(&session, 0), [(0.0, 1.0), (1.0, 2.0)]);
    assert!(session.project.tracks[1].clips.is_empty());
}

#[test]
fn move_onto_a_track_of_other_channels_is_refused() {
    let mut session = two_tracks();
    session.project.tracks[0].channels = 2;
    let args = Json::parse(r#"{"track":1,"clip":0,"by":0,"onto":0}"#).unwrap_or(Json::Null);
    assert!(session.run("clip.move", &args).is_err());
    assert_eq!(spans(&session, 1), [(0.0, 1.0)]);
}

#[test]
fn shift_moves_every_clip_of_the_track() {
    let mut session = tone(10, ramp(), (0.5, 0.5));
    let all = r#"{"track":0,"clip":1,"by":0.25,"all":true}"#;
    run(&mut session, &[("clip.split", "null"), ("clip.move", all)]);
    assert_eq!(spans(&session, 0), [(0.25, 0.75), (0.75, 1.25)]);
}

#[test]
fn trim_hides_audio_and_shows_it_again() {
    let mut session = tone(10, ramp(), (0.0, 0.0));
    let ramp = ramp();
    run(
        &mut session,
        &[("clip.trim", r#"{"track":0,"clip":0,"edge":"end","to":0.5}"#)],
    );
    assert_eq!(clips(&session, 0), [("tone", 0.0, &ramp[..5])]);
    run(
        &mut session,
        &[(
            "clip.trim",
            r#"{"track":0,"clip":0,"edge":"start","to":0.3}"#,
        )],
    );
    assert_eq!(clips(&session, 0), [("tone", 0.3, &ramp[3..5])]);
    let back = [
        (
            "clip.trim",
            r#"{"track":0,"clip":0,"edge":"start","to":-1}"#,
        ),
        ("clip.trim", r#"{"track":0,"clip":0,"edge":"end","to":3}"#),
    ];
    run(&mut session, &back);
    assert_eq!(clips(&session, 0), [("tone", 0.0, &ramp[..])]);
}

#[test]
fn trim_stops_at_the_next_clip() {
    let mut session = tone(10, ramp(), (0.5, 0.5));
    let steps = [
        ("clip.split", "null"),
        ("clip.trim", r#"{"track":0,"clip":0,"edge":"end","to":0.2}"#),
        ("clip.move", r#"{"track":0,"clip":1,"by":-0.1}"#),
        ("clip.trim", r#"{"track":0,"clip":0,"edge":"end","to":0.9}"#),
    ];
    run(&mut session, &steps);
    assert_eq!(spans(&session, 0), [(0.0, 0.4), (0.4, 0.9)]);
}

#[test]
fn stretch_keeps_the_pitch() {
    let mut session = session(&commands(), &sines(&[440.0]));
    run(
        &mut session,
        &[(
            "clip.stretch",
            r#"{"track":0,"clip":0,"edge":"end","to":2}"#,
        )],
    );
    let samples = &session.project.tracks[0].clips[0].channels[0];
    assert_eq!(samples.len(), 88_200);
    assert!(
        (frequency(samples) - 440.0).abs() < 5.0,
        "{}",
        frequency(samples)
    );
}
