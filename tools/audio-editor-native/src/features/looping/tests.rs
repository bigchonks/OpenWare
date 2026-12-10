use crate::app::commands;
use crate::model::{project::Track, session::Session, transport::State};
use crate::shared::json::Json::{self, Number};

/// An editor holding a silent 3 s track at 8 Hz with `start` to `end` s selected.
fn editor(start: f64, end: f64) -> Session {
    let mut editor = Session::new(commands(), None);
    editor
        .project
        .add_track(Track::new("gap", 8, vec![vec![0.0; 24]]));
    (editor.project.selection.start, editor.project.selection.end) = (start, end);
    editor
}

/// Runs `command` with the numbers `args` names.
fn run(editor: &mut Session, command: &str, args: &[(&str, f64)]) {
    let args = Json::object(args.iter().map(|(name, value)| (*name, Number(*value))));
    editor.run(command, &args).unwrap();
}

/// What state() gives of the transport: whether looping is on, and the loop region.
fn looped(editor: &Session) -> (Json, Json) {
    let state = editor.state();
    let transport = state.get("transport").unwrap();
    let read = |name| transport.get(name).cloned().unwrap();
    (read("looping"), read("loop"))
}

fn region(start: f64, end: f64) -> Json {
    Json::object([("start", Number(start)), ("end", Number(end))])
}

#[test]
fn playback_repeats_the_loop_set_to_the_selection() {
    let mut editor = editor(1.0, 1.5);
    run(&mut editor, "transport.loop-to-selection", &[]);
    run(&mut editor, "transport.play", &[]);
    run(&mut editor, "transport.wait", &[("seconds", 1.7)]);
    let transport = editor.project.transport;
    assert_eq!(transport.state, State::Playing);
    assert!((transport.position - 1.2).abs() < 1e-9);
    assert_eq!(looped(&editor), (Json::Bool(true), region(1.0, 1.5)));
}

#[test]
fn a_drag_in_the_timeline_sets_the_loop_from_its_earlier_end() {
    let mut editor = editor(0.0, 0.0);
    run(
        &mut editor,
        "transport.loop-region",
        &[("start", 1.0), ("end", 0.5)],
    );
    assert_eq!(looped(&editor), (Json::Bool(true), region(0.5, 1.0)));
    run(
        &mut editor,
        "transport.loop-region",
        &[("start", 2.0), ("end", 2.0)],
    );
    assert_eq!(looped(&editor).1, region(0.5, 1.0));
}

#[test]
fn after_clear_loop_playback_runs_to_the_end_and_stops() {
    let mut editor = editor(0.5, 1.0);
    run(&mut editor, "transport.loop-to-selection", &[]);
    run(&mut editor, "cursor.project-start", &[]);
    run(&mut editor, "transport.clear-loop", &[]);
    assert_eq!(looped(&editor), (Json::Bool(false), Json::Null));
    run(&mut editor, "transport.play", &[]);
    run(&mut editor, "transport.wait", &[("seconds", 2.6)]);
    assert_eq!(editor.project.transport.state, State::Playing);
    run(&mut editor, "transport.wait", &[("seconds", 0.6)]);
    assert_eq!(editor.project.transport.state, State::Stopped);
}

#[test]
fn play_once_and_looping_switched_off_end_the_repeats() {
    let mut editor = editor(0.5, 1.0);
    run(&mut editor, "transport.loop-to-selection", &[]);
    run(&mut editor, "transport.play-once", &[]);
    run(&mut editor, "transport.wait", &[("seconds", 0.6)]);
    assert_eq!(editor.project.transport.state, State::Stopped);
    run(&mut editor, "transport.play", &[]);
    run(&mut editor, "transport.wait", &[("seconds", 0.6)]);
    editor.run("transport.looping", &Json::Null).unwrap();
    run(&mut editor, "transport.wait", &[("seconds", 0.45)]);
    assert_eq!(editor.project.transport.state, State::Stopped);
}

#[test]
fn enable_looping_without_a_loop_takes_the_selection_or_the_first_four_seconds() {
    let mut editor = editor(1.0, 1.0);
    editor.run("transport.looping", &Json::Null).unwrap();
    assert_eq!(looped(&editor), (Json::Bool(true), region(0.0, 4.0)));
    let off = Json::object([("on", Json::Bool(false))]);
    editor.run("transport.looping", &off).unwrap();
    assert_eq!(looped(&editor), (Json::Bool(false), region(0.0, 4.0)));
    let mut editor = self::editor(0.25, 2.0);
    let on = Json::object([("on", Json::Bool(true))]);
    editor.run("transport.looping", &on).unwrap();
    assert_eq!(looped(&editor).1, region(0.25, 2.0));
}

#[test]
fn loop_in_and_out_go_at_the_cursor_or_the_play_head() {
    let mut editor = editor(2.0, 2.0);
    run(&mut editor, "transport.loop-in", &[]);
    assert_eq!(looped(&editor), (Json::Bool(false), region(2.0, 2.0)));
    run(&mut editor, "cursor.project-start", &[]);
    run(&mut editor, "transport.play", &[]);
    run(&mut editor, "transport.wait", &[("seconds", 2.5)]);
    run(&mut editor, "transport.loop-out", &[]);
    assert_eq!(looped(&editor).1, region(2.0, 2.5));
    run(&mut editor, "transport.wait", &[("seconds", 0.25)]);
    run(&mut editor, "transport.loop-in", &[]);
    assert_eq!(looped(&editor).1, region(2.75, 2.75));
}
