use super::tests::steps;
use super::{COMMANDS, RECORD_COMMANDS};
use crate::model::project::Track;
use crate::model::session::Session;
use crate::model::transport::State;
use crate::shared::json::Json;

/// What Test Input plays over and over, at 10 Hz.
const INPUT: [f32; 4] = [0.1, 0.2, 0.3, 0.4];

/// A session whose Test Input plays INPUT, recording `channels` channels, with `tracks` open, the
/// first selected, and the cursor at `cursor`.
fn recorder(channels: usize, tracks: Vec<Track>, cursor: f64) -> Session {
    let mut session = Session::new([&COMMANDS[..], &RECORD_COMMANDS].concat(), None);
    session.devices.input = Some((10, vec![INPUT.to_vec()]));
    (session.devices.channels, session.project.rate) = (channels, 10);
    tracks
        .into_iter()
        .for_each(|track| session.project.add_track(track));
    if let Some(first) = session.project.tracks.first_mut() {
        first.selected = true;
    }
    (
        session.project.selection.start,
        session.project.selection.end,
    ) = (cursor, cursor);
    session
}

/// The start of each clip of the track at `track`, with its samples, one list per channel.
fn clips(session: &Session, track: usize) -> Vec<(f64, Vec<Vec<f32>>)> {
    let clips = session.project.tracks[track].clips.iter();
    clips
        .map(|clip| (clip.start, clip.channels.clone()))
        .collect()
}

/// INPUT played over and over for `frames` frames.
fn looped(frames: usize) -> Vec<f32> {
    INPUT.iter().copied().cycle().take(frames).collect()
}

fn names(session: &Session) -> Vec<&str> {
    let tracks = session.project.tracks.iter();
    tracks.map(|track| track.name.as_str()).collect()
}

#[test]
fn recording_an_empty_project_makes_a_track_of_recording_channels() {
    let mut session = recorder(2, Vec::new(), 0.0);
    steps(&mut session, &["transport.record"]);
    let state = session.state();
    let transport = state.get("transport").and_then(|it| it.get("state"));
    assert_eq!(transport.and_then(Json::as_str), Some("recording"));
    assert_eq!(State::Recording.names().1, "Recording.");
    steps(&mut session, &["1", "transport.play"]);
    assert_eq!(session.project.transport.state, State::Stopped);
    assert_eq!(names(&session), ["Audio 1"]);
    assert_eq!(clips(&session, 0), [(0.0, vec![looped(10); 2])]);
    assert_eq!(
        session.project.history.undoes().map(|step| &*step.name),
        Some("Record")
    );
}

#[test]
fn recording_goes_into_the_selected_track_of_as_many_channels_from_the_cursor() {
    let gap = Track::new("gap", 10, vec![vec![0.5; 30]]);
    let mut session = recorder(1, vec![gap], 3.0);
    steps(&mut session, &["transport.record", "1", "transport.stop"]);
    assert_eq!(names(&session), ["gap"]);
    let recorded = clips(&session, 0);
    assert_eq!(recorded[1], (3.0, vec![looped(10)]));
    assert_eq!(recorded[0], (0.0, vec![vec![0.5; 30]]));
}

#[test]
fn a_selected_track_of_other_channels_or_record_new_track_records_onto_a_new_track() {
    let tone = || Track::new("tone", 10, vec![vec![0.5; 10]]);
    for (channels, command) in [(2, "transport.record"), (1, "transport.record-new-track")] {
        let mut session = recorder(channels, vec![tone()], 0.0);
        steps(&mut session, &[command, "0.5", "transport.play"]);
        assert_eq!(names(&session), ["tone", "Audio 1"]);
        assert_eq!(session.project.tracks[0], tone());
        let recorded = clips(&session, 1);
        assert_eq!(recorded, [(0.0, vec![looped(5); channels])]);
    }
}

#[test]
fn a_pause_keeps_out_what_plays_meanwhile() {
    let mut session = recorder(1, Vec::new(), 0.0);
    steps(
        &mut session,
        &["transport.record", "0.5", "transport.pause"],
    );
    assert_eq!(session.project.transport.state, State::Paused);
    steps(&mut session, &["1", "transport.pause"]);
    assert_eq!(session.project.transport.state, State::Recording);
    steps(&mut session, &["0.5", "transport.play"]);
    assert_eq!(clips(&session, 0), [(0.0, vec![looped(10)])]);
}

#[test]
fn recording_waits_until_playback_stops_and_replaces_the_audio_it_covers() {
    let gap = Track::new("gap", 10, vec![vec![0.5; 30]]);
    let mut session = recorder(1, vec![gap], 1.0);
    steps(&mut session, &["transport.play"]);
    let refused = session.run("transport.record", &Json::Null);
    assert!(refused.is_err());
    steps(&mut session, &["transport.stop", "transport.record", "0.5"]);
    steps(&mut session, &["transport.stop"]);
    let starts: Vec<f64> = clips(&session, 0).iter().map(|clip| clip.0).collect();
    assert_eq!(starts, [0.0, 1.0, 1.5]);
    assert_eq!(clips(&session, 0)[1].1, [looped(5)]);
}
