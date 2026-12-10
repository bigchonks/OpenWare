use super::COMMANDS;
use crate::model::{project::Track, session::Session, transport::State};
use crate::shared::json::Json;

/// A session holding a one-second track at 4 Hz after `command` with `speed`, and its result.
fn after(command: &str, speed: f64) -> (Session, Result<Json, String>) {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let track = Track::new("tone", 4, vec![vec![0.5; 4]]);
    session.project.add_track(track);
    let args = Json::object([("speed", Json::Number(speed))]);
    let result = session.run(command, &args);
    (session, result)
}

#[test]
fn playing_at_double_speed_ends_in_half_the_time() {
    let (mut session, _) = after("transport.playback-speed", 2.0);
    session.run("transport.play-at-speed", &Json::Null).unwrap();
    let transport = &mut session.project.transport;
    transport.advance(0.25);
    assert_eq!((transport.state, transport.position), (State::Playing, 0.5));
    transport.advance(0.3);
    assert_eq!(transport.state, State::Stopped);
    assert_eq!(session.project.tracks[0].clips[0].channels[0], [0.5; 4]);
}

#[test]
fn playback_speed_stays_from_one_hundredth_to_three() {
    let (session, result) = after("transport.playback-speed", 4.0);
    assert!(result.is_err());
    assert_eq!(session.project.transport.speed, 1.0);
}
