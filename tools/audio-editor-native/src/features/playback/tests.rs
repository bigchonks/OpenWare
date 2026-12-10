use super::COMMANDS;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// A player of a 3 s track at 10 Hz, with `start` to `end` s selected.
fn player(start: f64, end: f64) -> Session {
    let mut player = Session::new(COMMANDS.to_vec(), None);
    let track = Track::new("gap", 10, vec![vec![0.25; 30]]);
    player.project.add_track(track);
    (player.project.selection.start, player.project.selection.end) = (start, end);
    player
}

/// Runs each step: a command, or for a number, transport.wait for that many seconds.
pub(super) fn steps(player: &mut Session, steps: &[&str]) {
    for step in steps {
        let wait = step.parse::<f64>().ok();
        let args = wait.map_or(Json::Null, |seconds| {
            Json::object([("seconds", Json::Number(seconds))])
        });
        let command = if wait.is_some() {
            "transport.wait"
        } else {
            step
        };
        player.run(command, &args).unwrap();
    }
}

/// What the state gives of the transport: its state, and Audio position to the millisecond.
fn transport(player: &Session) -> (String, i64) {
    let state = player.state();
    let read = |name| {
        state
            .get("transport")
            .and_then(|transport| transport.get(name))
    };
    let position = read("position").and_then(Json::as_f64).unwrap();
    let playing = read("state").and_then(Json::as_str).unwrap();
    (playing.to_string(), (position * 1000.0).round() as i64)
}

fn selected(player: &Session) -> (f64, f64) {
    (player.project.selection.start, player.project.selection.end)
}

#[test]
fn the_cursor_plays_to_the_projects_end_then_stops_with_the_cursor_kept() {
    let mut player = player(1.0, 1.0);
    steps(&mut player, &["transport.play", "1.5"]);
    assert_eq!(transport(&player), ("playing".to_string(), 2500));
    steps(&mut player, &["0.75"]);
    assert_eq!(transport(&player), ("stopped".to_string(), 1000));
}

#[test]
fn a_selection_plays_inside_it_and_play_again_stops() {
    let mut player = player(1.0, 1.5);
    steps(&mut player, &["transport.play", "0.2"]);
    assert_eq!(transport(&player), ("playing".to_string(), 1200));
    steps(&mut player, &["transport.play"]);
    assert_eq!(transport(&player), ("stopped".to_string(), 1000));
    steps(&mut player, &["transport.play-once", "0.6"]);
    assert_eq!(transport(&player).0, "stopped");
}

#[test]
fn pause_holds_the_play_head_and_resumes_from_the_same_place() {
    let mut player = player(0.0, 0.0);
    steps(
        &mut player,
        &["transport.play", "0.5", "transport.pause", "1"],
    );
    assert_eq!(transport(&player), ("paused".to_string(), 500));
    steps(&mut player, &["transport.pause", "0.25"]);
    assert_eq!(transport(&player), ("playing".to_string(), 750));
    steps(&mut player, &["transport.stop"]);
    assert_eq!(transport(&player), ("stopped".to_string(), 0));
}

#[test]
fn play_and_set_cursor_stops_with_the_cursor_at_the_play_head() {
    let mut player = player(0.0, 0.0);
    steps(&mut player, &["transport.play-set-cursor", "1.25"]);
    steps(&mut player, &["transport.play-set-cursor"]);
    assert_eq!(selected(&player), (1.25, 1.25));
    assert_eq!(transport(&player), ("stopped".to_string(), 1250));
}

#[test]
fn the_cursor_moves_and_the_selection_extends_to_the_projects_ends() {
    let mut player = player(1.0, 1.0);
    steps(&mut player, &["cursor.project-end"]);
    assert_eq!(selected(&player), (3.0, 3.0));
    steps(&mut player, &["select.to-project-start"]);
    assert_eq!(selected(&player), (0.0, 3.0));
    steps(
        &mut player,
        &["cursor.project-start", "select.to-project-end"],
    );
    assert_eq!(selected(&player), (0.0, 3.0));
}

#[test]
fn waiting_needs_a_number_of_seconds() {
    let mut player = player(0.0, 0.0);
    let problem = player.run("transport.wait", &Json::Null).unwrap_err();
    assert_eq!(problem, "How long to wait is not a number of seconds.");
}

/// Each channel's dBFS peak from the last wait.
fn output(player: &Session) -> Vec<f64> {
    let state = player.state();
    let output = state.get("transport").and_then(|it| it.get("output"));
    let Some(Json::Array(peaks)) = output else {
        panic!("the transport gives no output");
    };
    peaks.iter().filter_map(Json::as_f64).collect()
}

#[test]
fn playback_sends_the_mix_while_it_plays_and_nothing_otherwise() {
    let mut player = player(0.0, 0.0);
    player.project.rate = 10;
    assert!(output(&player).is_empty());
    steps(&mut player, &["transport.play", "0.5"]);
    let sent = output(&player);
    assert_eq!(sent.len(), 2);
    assert!(sent.iter().all(|peak| (peak + 12.041).abs() < 0.001));
    steps(&mut player, &["transport.pause", "0.5"]);
    assert!(output(&player).is_empty());
    steps(&mut player, &["transport.pause", "3", "0.2"]);
    assert!(output(&player).is_empty());
}
