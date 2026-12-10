use super::toolbar::typed;
use super::{COMMANDS, Field, parse_time};
use crate::model::project::{Selection, Track};
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::time::format_time;

/// A session of a mono track at 10 Hz per length in frames, named after its index.
fn session(lengths: &[usize]) -> Session {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    for (index, frames) in lengths.iter().enumerate() {
        let track = Track::new(&index.to_string(), 10, vec![vec![0.0; *frames]]);
        session.project.add_track(track);
    }
    session
}

fn run(session: &mut Session, command: &str, args: &str) -> Result<Json, String> {
    session.run(command, &Json::parse(args).unwrap())
}

/// The selected time, and the indices of the selected tracks.
fn selected(session: &Session) -> (f64, f64, Vec<usize>) {
    let tracks = session.project.tracks.iter().enumerate();
    let chosen = tracks.filter(|(_, track)| track.selected).map(|(at, _)| at);
    let selection = session.project.selection;
    (selection.start, selection.end, chosen.collect())
}

#[test]
fn a_drag_selects_the_time_it_crosses_on_the_tracks_it_crosses() {
    let mut session = session(&[10, 30]);
    let drag = r#"{"start": 0.8, "end": 0.2, "tracks": [0, 1]}"#;
    run(&mut session, "select.time", drag).unwrap();
    assert_eq!(selected(&session), (0.2, 0.8, vec![0, 1]));
}

#[test]
fn an_edge_given_alone_takes_the_other_along_when_it_passes_it() {
    let mut session = session(&[10]);
    let cursor = r#"{"start": 0.1, "end": 0.1, "tracks": [0]}"#;
    run(&mut session, "select.time", cursor).unwrap();
    run(&mut session, "select.time", r#"{"start": 0.2}"#).unwrap();
    assert_eq!(selected(&session), (0.2, 0.2, vec![0]));
    run(&mut session, "select.time", r#"{"end": 0.6}"#).unwrap();
    assert_eq!(selected(&session), (0.2, 0.6, vec![0]));
    run(&mut session, "select.time", r#"{"end": 0.1}"#).unwrap();
    assert_eq!(selected(&session), (0.1, 0.1, vec![0]));
}

#[test]
fn typed_times_are_read_and_others_rejected_without_a_change() {
    let mut session = session(&[10]);
    run(&mut session, "select.time", r#"{"end": "00:00:01.500"}"#).unwrap();
    assert_eq!(selected(&session), (0.0, 1.5, vec![]));
    let problem = run(&mut session, "select.time", r#"{"start": "soon"}"#);
    assert_eq!(problem, Err("soon is not a time.".to_string()));
    let missing = run(&mut session, "select.time", r#"{"tracks": [3]}"#);
    assert_eq!(missing, Err("There is no such track.".to_string()));
    assert_eq!(selected(&session), (0.0, 1.5, vec![]));
}

#[test]
fn shift_and_a_click_moves_the_nearer_edge_of_the_selection() {
    let mut session = session(&[10]);
    run(
        &mut session,
        "select.time",
        r#"{"start": 0.25, "end": 0.25}"#,
    )
    .unwrap();
    run(&mut session, "select.extend", r#"{"to": 0.75}"#).unwrap();
    assert_eq!(selected(&session), (0.25, 0.75, vec![]));
    run(&mut session, "select.extend", r#"{"to": 0.4}"#).unwrap();
    assert_eq!(selected(&session), (0.4, 0.75, vec![]));
    run(&mut session, "select.extend", r#"{"to": 0.1}"#).unwrap();
    assert_eq!(selected(&session), (0.1, 0.75, vec![]));
}

#[test]
fn a_track_name_selects_its_track_alone_adds_or_removes_it_or_a_range() {
    let mut session = session(&[10, 10, 10, 10]);
    let mut select = |track: usize, mode: &str| {
        let args = format!(r#"{{"track": {track}, "mode": "{mode}"}}"#);
        run(&mut session, "track.select", &args).unwrap();
        selected(&session).2
    };
    assert_eq!(select(1, "single"), [1]);
    assert_eq!(select(3, "toggle"), [1, 3]);
    assert_eq!(select(1, "toggle"), [3]);
    assert_eq!(select(0, "range"), [0, 1]);
    assert_eq!(select(3, "range"), [1, 2, 3]);
    let wrong = run(
        &mut session,
        "track.select",
        r#"{"track": 0, "mode": "all"}"#,
    );
    assert_eq!(
        wrong,
        Err("all is not a way to select a track.".to_string())
    );
}

#[test]
fn all_selects_every_track_to_the_end_and_none_keeps_the_time() {
    let mut session = session(&[10, 30]);
    run(&mut session, "select.all", "null").unwrap();
    assert_eq!(selected(&session), (0.0, 3.0, vec![0, 1]));
    run(&mut session, "select.none", "null").unwrap();
    assert_eq!(selected(&session), (0.0, 3.0, vec![]));
}

#[test]
fn the_selection_mode_is_one_of_the_toolbars_four() {
    let mut session = session(&[10]);
    run(
        &mut session,
        "view.selection-mode",
        r#"{"mode": "length-center"}"#,
    )
    .unwrap();
    assert_eq!(session.project.selection_mode, "length-center");
    let wrong = run(&mut session, "view.selection-mode", r#"{"mode": "length"}"#);
    assert_eq!(wrong, Err("length is not a selection mode.".to_string()));
    assert_eq!(session.project.selection_mode, "length-center");
}

#[test]
fn times_read_and_show_as_hours_minutes_seconds_and_milliseconds() {
    assert_eq!(format_time(0.25), "00:00:00.250");
    assert_eq!(format_time(3725.5), "01:02:05.500");
    assert_eq!(parse_time(" 1:02:05.5 "), Some(3725.5));
    assert_eq!(parse_time("0.2"), Some(0.2));
    let wrong = ["", "-1", "1:-30", "inf", "Interface check"];
    assert_eq!(wrong.map(parse_time), [None; 5]);
}

#[test]
fn a_time_typed_into_a_field_keeps_what_the_other_field_shows() {
    let selection = Selection {
        start: 1.0,
        end: 3.0,
        ..Selection::default()
    };
    let edges =
        |start: &str, end: &str| Json::parse(&format!(r#"{{"start":{start},"end":{end}}}"#));
    let (start_end, start_length) = ([Field::Start, Field::End], [Field::Start, Field::Length]);
    let (length_end, length_center) = ([Field::Length, Field::End], [Field::Length, Field::Center]);
    let cases = [
        (start_end, Field::End, "4", edges("null", "4")),
        (start_length, Field::Start, "2", edges("2", "4")),
        (start_length, Field::Length, "1", edges("null", "2")),
        (length_end, Field::Length, "1", edges("2", "null")),
        (length_end, Field::End, "5", edges("3", "5")),
        (length_center, Field::Length, "1", edges("1.5", "2.5")),
        (length_center, Field::Center, "5", edges("4", "6")),
    ];
    for (fields, field, text, expected) in cases {
        assert_eq!(Ok(typed(fields, field, text, &selection)), expected);
    }
    let wrong = typed(start_end, Field::End, "later", &selection);
    assert_eq!(Ok(wrong), Json::parse(r#"{"end": "later"}"#));
}
