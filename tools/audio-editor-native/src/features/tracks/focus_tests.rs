use super::tests::{names, run, selected, tracks};
use crate::model::session::Session;
use crate::shared::json::Json;

/// Runs each `command {args}` line, failing the test at the first that rejects.
fn steps(session: &mut Session, lines: &[&str]) {
    for line in lines {
        let (command, args) = line.split_once(' ').unwrap_or((line, "null"));
        assert!(run(session, command, args).is_ok(), "{line}");
    }
}

#[test]
fn up_and_down_move_the_focus_and_stop_at_the_ends() {
    let mut session = tracks(&["tone", "stereo", "gap"]);
    assert_eq!(session.project.focused(), None);
    steps(&mut session, &["focus.next"]);
    assert_eq!(
        session.project.focused(),
        Some(0),
        "the first track takes it"
    );
    steps(&mut session, &["focus.next", "focus.next", "focus.next"]);
    assert_eq!(session.project.focused(), Some(2));
    steps(
        &mut session,
        &["focus.previous", "track.focus {\"track\": 0}"],
    );
    steps(&mut session, &["focus.previous"]);
    assert_eq!(session.project.focused(), Some(0));
    assert_eq!(
        selected(&session),
        [false; 3],
        "moving alone selects nothing"
    );
    let state = session.state();
    assert_eq!(state.get("focus"), Some(&Json::Number(0.0)));
}

#[test]
fn enter_adds_or_removes_the_focused_track_and_shift_selects_both() {
    let mut session = tracks(&["tone", "stereo", "gap"]);
    let moves = ["track.focus {\"track\": 0}", "focus.next", "focus.next"];
    steps(&mut session, &moves);
    steps(&mut session, &["focus.toggle"]);
    assert_eq!(selected(&session), [false, false, true]);
    steps(&mut session, &["focus.toggle", "focus.previous-select"]);
    assert_eq!(selected(&session), [false, true, true]);
    assert_eq!(session.project.focused(), Some(1));
    assert!(run(&mut session, "track.focus", "{\"track\": 3}").is_err());
}

#[test]
fn the_track_menu_lists_its_items_and_focuses_its_track() {
    let mut session = tracks(&["tone", "gap"]);
    assert_eq!(run(&mut session, "track.menu", "null"), Ok(Json::Null));
    let items = run(&mut session, "track.menu", "{\"track\": 1}");
    let items = items.unwrap_or(Json::Null);
    assert_eq!(items.as_array().first(), Some(&Json::from("Rename Track")));
    assert_eq!(items.as_array().len(), 5);
    assert_eq!(session.project.focused(), Some(1));
}

#[test]
fn the_focus_follows_its_track_when_tracks_move_or_go() {
    let mut session = tracks(&["a", "b", "c", "d"]);
    steps(
        &mut session,
        &[
            "track.focus {\"track\": 1}",
            "track.move-top {\"track\": 0}",
        ],
    );
    steps(&mut session, &["track.move {\"track\": 1, \"to\": 3}"]);
    assert_eq!(names(&session), ["a", "c", "d", "b"]);
    assert_eq!(session.project.focused(), Some(3));
    steps(&mut session, &["track.delete {\"track\": 0}"]);
    assert_eq!(session.project.focused(), Some(2));
    session.project.tracks[0].selected = true;
    steps(&mut session, &["tracks.remove"]);
    assert_eq!(
        (names(&session), session.project.focused()),
        (vec!["d", "b"], Some(1))
    );
    steps(&mut session, &["tracks.add-mono"]);
    assert_eq!(
        session.project.focused(),
        Some(2),
        "a new track takes the focus"
    );
}

#[test]
fn while_the_focus_cycles_it_moves_past_the_ends_to_the_other_end() {
    let mut session = tracks(&["tone", "stereo", "gap"]);
    let cycles = Json::parse(r#"{"moveTrackFocusCycles": true}"#).unwrap();
    session.project.preferences.change(&cycles).unwrap();
    steps(&mut session, &["focus.next", "focus.previous"]);
    assert_eq!(session.project.focused(), Some(2));
    steps(&mut session, &["focus.next"]);
    assert_eq!(session.project.focused(), Some(0));
}
