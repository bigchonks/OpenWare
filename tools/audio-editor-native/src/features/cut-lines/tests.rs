use super::COMMANDS;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// A 10 Hz session with a track of 2 s counting up its samples, from which a cut removed 0.5 to
/// 1 s, leaving a cut line holding it at 0.5 s.
fn cut_counting() -> Session {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let samples = (0..20).map(|at| at as f32).collect();
    let mut track = Track::new("count", 10, vec![samples]);
    track.leave_cut_line(track.copy(0.5, 1.0), (0.5, 1.0));
    track.remove(0.5, 1.0);
    session.project.add_track(track);
    session
}

/// Every sample of the track, clip after clip.
fn samples(session: &Session) -> Vec<f32> {
    let clips = session.project.tracks[0].clips.iter();
    clips.flat_map(|clip| clip.channels[0].clone()).collect()
}

fn run(session: &mut Session, command: &str, args: &str) -> Result<Json, String> {
    session.run(command, &Json::parse(args).unwrap())
}

#[test]
fn restoring_puts_the_audio_back_where_it_was_and_removes_the_line() {
    let mut session = cut_counting();
    assert_eq!(samples(&session).len(), 15);
    run(&mut session, "cut-line.restore", r#"{"track":0,"line":0}"#).unwrap();
    let whole: Vec<f32> = (0..20).map(|at| at as f32).collect();
    assert_eq!(samples(&session), whole);
    assert!(session.project.tracks[0].cut_lines.is_empty());
    assert_eq!(session.project.history.steps.len(), 2);
}

#[test]
fn removing_keeps_the_cut_and_a_line_that_is_not_there_is_refused() {
    let mut session = cut_counting();
    for wrong in [
        r#"{"track":0,"line":1}"#,
        r#"{"track":1,"line":0}"#,
        r#"{"track":0,"line":0.5}"#,
        r#"{"track":0,"line":-1}"#,
        r#"{"track":0}"#,
        "null",
    ] {
        assert!(
            run(&mut session, "cut-line.remove", wrong).is_err(),
            "{wrong}"
        );
    }
    run(&mut session, "cut-line.remove", r#"{"track":0,"line":0}"#).unwrap();
    assert!(session.project.tracks[0].cut_lines.is_empty());
    assert_eq!(samples(&session).len(), 15);
}

#[test]
fn a_later_cut_before_a_line_moves_it_up_and_one_across_it_takes_it() {
    let mut track = cut_counting().project.tracks.remove(0);
    track.leave_cut_line(track.copy(0.1, 0.3), (0.1, 0.3));
    let lines: Vec<f64> = track.cut_lines.iter().map(|line| line.at).collect();
    assert_eq!(lines.len(), 2);
    assert!(
        (lines[0] - 0.1).abs() < 1e-9 && (lines[1] - 0.3).abs() < 1e-9,
        "{lines:?}"
    );
    track.leave_cut_line(track.copy(0.2, 0.4), (0.2, 0.4));
    let lines: Vec<f64> = track.cut_lines.iter().map(|line| line.at).collect();
    assert_eq!(lines, [0.1, 0.2]);
}
