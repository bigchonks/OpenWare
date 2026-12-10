use super::COMMANDS;
use crate::model::project::{Clip, Track};
use crate::model::session::Session;
use crate::shared::json::Json;

/// A session of one selected 10 Hz mono track whose clips each span the given seconds, with the
/// cursor at 0 s.
fn editor(spans: &[(f64, f64)]) -> Session {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let mut track = Track::new("gap", 10, vec![Vec::new()]);
    track.selected = true;
    track.clips = spans.iter().map(|span| clip(*span)).collect();
    session.project.tracks.push(track);
    session
}

fn clip((start, end): (f64, f64)) -> Clip {
    let frames = ((end - start) * 10.0).round() as usize;
    let channels = vec![vec![0.5; frames]];
    let name = "gap".to_string();
    Clip::new(name, start, channels)
}

/// Runs `command` and gives the selection it leaves, rounded to the millisecond.
fn after(session: &mut Session, command: &str) -> (f64, f64) {
    assert_eq!(session.run(command, &Json::Null), Ok(Json::Null));
    let selection = session.project.selection;
    let round = |time: f64| (time * 1000.0).round() / 1000.0;
    (round(selection.start), round(selection.end))
}

fn select(session: &mut Session, start: f64, end: f64) {
    let selection = &mut session.project.selection;
    (selection.start, selection.end) = (start, end);
}

#[test]
fn seeking_moves_by_the_seek_periods_within_the_project() {
    let mut session = editor(&[(0.0, 3.0)]);
    assert_eq!(after(&mut session, "cursor.seek-forward"), (1.0, 1.0));
    assert_eq!(after(&mut session, "cursor.seek-forward"), (2.0, 2.0));
    assert_eq!(after(&mut session, "cursor.seek-back"), (1.0, 1.0));
    assert_eq!(after(&mut session, "cursor.long-seek-forward"), (3.0, 3.0));
    assert_eq!(after(&mut session, "cursor.long-seek-back"), (0.0, 0.0));
}

#[test]
fn track_start_and_end_follow_the_selected_audio() {
    let mut session = editor(&[(0.5, 1.0), (2.0, 2.5)]);
    select(&mut session, 1.0, 1.0);
    assert_eq!(after(&mut session, "cursor.track-end"), (2.5, 2.5));
    assert_eq!(after(&mut session, "cursor.track-start"), (0.5, 0.5));
}

#[test]
fn clip_boundaries_are_visited_in_turn() {
    let mut session = editor(&[(0.0, 0.5), (2.5, 3.0)]);
    let next = "cursor.next-clip-boundary";
    assert_eq!(after(&mut session, next), (0.5, 0.5));
    assert_eq!(after(&mut session, next), (2.5, 2.5));
    assert_eq!(after(&mut session, next), (3.0, 3.0));
    assert_eq!(after(&mut session, next), (3.0, 3.0));
    let previous = "cursor.previous-clip-boundary";
    assert_eq!(after(&mut session, previous), (2.5, 2.5));
}

#[test]
fn arrows_collapse_a_selection_or_move_by_a_pixel() {
    let mut session = editor(&[(0.0, 3.0)]);
    select(&mut session, 1.0, 2.0);
    assert_eq!(after(&mut session, "cursor.right"), (2.0, 2.0));
    // The view spans 1 s over 1000 pixels, so a pixel is 1 ms.
    assert_eq!(after(&mut session, "cursor.left"), (1.999, 1.999));
    select(&mut session, 1.0, 2.0);
    assert_eq!(after(&mut session, "cursor.left"), (1.0, 1.0));
}

#[test]
fn the_cursor_goes_to_either_end_of_the_selection() {
    let mut session = editor(&[(0.0, 3.0)]);
    select(&mut session, 1.0, 2.0);
    assert_eq!(after(&mut session, "cursor.selection-end"), (2.0, 2.0));
    select(&mut session, 1.0, 2.0);
    assert_eq!(after(&mut session, "cursor.selection-start"), (1.0, 1.0));
}
