use super::select_commands::SELECT_COMMANDS;
use super::zero_crossings::zero_crossing_near;
use crate::model::project::{Clip, Track};
use crate::model::session::Session;
use crate::model::transport::State;
use crate::shared::json::Json;

/// A session of tracks at 10 Hz, each named after its index and holding a silent clip per span
/// in seconds.
fn session(tracks: &[&[(f64, f64)]]) -> Session {
    let mut session = Session::new(SELECT_COMMANDS.to_vec(), None);
    for (index, spans) in tracks.iter().enumerate() {
        let mut track = Track::empty(&index.to_string(), 10, 1);
        for (start, end) in spans.iter().copied() {
            let frames = ((end - start) * 10.0).round() as usize;
            let (name, channels) = (index.to_string(), vec![vec![0.0; frames]]);
            track.clips.push(Clip::new(name, start, channels));
        }
        session.project.add_track(track);
    }
    session
}

/// Selects `start` to `end` on the tracks at `tracks`.
fn select(session: &mut Session, (start, end): (f64, f64), tracks: &[usize]) {
    let project = &mut session.project;
    (project.selection.start, project.selection.end) = (start, end);
    for (index, track) in project.tracks.iter_mut().enumerate() {
        track.selected = tracks.contains(&index);
    }
}

/// Runs `command` and gives the selected time after it.
fn run(session: &mut Session, command: &str) -> (f64, f64) {
    session.run(command, &Json::Null).unwrap();
    let selection = session.project.selection;
    (selection.start, selection.end)
}

#[test]
fn in_all_tracks_selects_every_track_keeping_the_time() {
    let mut session = session(&[&[(0.0, 1.0)], &[(0.0, 3.0)]]);
    select(&mut session, (0.2, 0.8), &[0]);
    assert_eq!(run(&mut session, "select.all-tracks"), (0.2, 0.8));
    assert!(session.project.tracks.iter().all(|track| track.selected));
}

#[test]
fn the_region_commands_reach_the_ends_of_the_selected_tracks_audio() {
    let mut session = session(&[&[(0.5, 1.0), (2.5, 3.0)], &[(0.0, 4.0)]]);
    select(&mut session, (1.0, 1.0), &[0]);
    assert_eq!(run(&mut session, "select.cursor-to-track-end"), (1.0, 3.0));
    select(&mut session, (2.0, 2.0), &[0]);
    assert_eq!(
        run(&mut session, "select.track-start-to-cursor"),
        (0.5, 2.0)
    );
    assert_eq!(run(&mut session, "select.track-start-to-end"), (0.5, 3.0));
    select(&mut session, (2.0, 2.0), &[]);
    assert_eq!(run(&mut session, "select.track-start-to-end"), (0.0, 4.0));
}

#[test]
fn a_stored_selection_comes_back_and_nothing_changes_before_one_is_stored() {
    let mut session = session(&[&[(0.0, 3.0)]]);
    select(&mut session, (0.2, 0.4), &[0]);
    assert_eq!(run(&mut session, "select.retrieve"), (0.2, 0.4));
    run(&mut session, "select.store");
    select(&mut session, (0.0, 3.0), &[0]);
    assert_eq!(run(&mut session, "select.retrieve"), (0.2, 0.4));
}

#[test]
fn the_stored_cursor_is_the_play_head_while_playing() {
    let mut session = session(&[&[(0.0, 3.0)]]);
    select(&mut session, (1.5, 2.0), &[0]);
    assert_eq!(run(&mut session, "cursor.to-stored"), (1.5, 2.0));
    run(&mut session, "select.store-cursor");
    select(&mut session, (0.0, 3.0), &[0]);
    assert_eq!(run(&mut session, "cursor.to-stored"), (1.5, 1.5));
    let transport = &mut session.project.transport;
    (transport.state, transport.position) = (State::Playing, 2.5);
    run(&mut session, "select.store-cursor");
    assert_eq!(run(&mut session, "cursor.to-stored"), (2.5, 2.5));
}

#[test]
fn the_play_head_moves_an_edge_only_while_playing() {
    let mut session = session(&[&[(0.0, 3.0)]]);
    select(&mut session, (1.0, 2.0), &[0]);
    assert_eq!(run(&mut session, "select.left-at-playback"), (1.0, 2.0));
    let transport = &mut session.project.transport;
    (transport.state, transport.position) = (State::Paused, 0.5);
    assert_eq!(run(&mut session, "select.left-at-playback"), (0.5, 2.0));
    session.project.transport.position = 2.5;
    assert_eq!(run(&mut session, "select.right-at-playback"), (0.5, 2.5));
}

#[test]
fn clips_and_clip_boundaries_are_selected_in_turn() {
    let mut session = session(&[&[(0.0, 0.5), (2.5, 3.0)], &[(1.0, 2.0)]]);
    select(&mut session, (0.0, 0.5), &[0]);
    assert_eq!(run(&mut session, "select.next-clip"), (2.5, 3.0));
    assert_eq!(run(&mut session, "select.next-clip"), (2.5, 3.0));
    assert_eq!(run(&mut session, "select.previous-clip"), (0.0, 0.5));
    select(&mut session, (1.0, 1.0), &[0]);
    assert_eq!(
        run(&mut session, "select.previous-boundary-to-cursor"),
        (0.5, 1.0)
    );
    assert_eq!(
        run(&mut session, "select.cursor-to-next-boundary"),
        (0.5, 2.5)
    );
    select(&mut session, (0.2, 0.2), &[]);
    assert_eq!(run(&mut session, "select.next-clip"), (1.0, 2.0));
}

/// A track of one clip holding `samples` at 10 Hz.
fn wave(samples: &[f32]) -> Track {
    Track::new("wave", 10, vec![samples.to_vec()])
}

#[test]
fn the_quietest_sample_beside_a_nearby_crossing_wins_the_nearer_between_equals() {
    let track = wave(&[0.5, 0.3, -0.05, -0.4, -0.2, 0.2, 0.6, 0.7]);
    assert_eq!(zero_crossing_near(&track, 0, 3), 2);
    assert_eq!(zero_crossing_near(&track, 6, 2), 5);
    let rising = wave(&[0.5, 0.6, 0.7, 0.8, 0.9, 1.0]);
    assert_eq!(zero_crossing_near(&rising, 2, 1), 2);
}

#[test]
fn every_channel_counts_and_silence_is_a_crossing() {
    let left = vec![0.4, 0.3, 0.2, 0.1, 0.2];
    let track = Track::new("stereo", 10, vec![left, vec![0.0; 5]]);
    assert_eq!(zero_crossing_near(&track, 1, 4), 3);
}

#[test]
fn at_zero_crossings_moves_both_edges_beside_crossings_and_keeps_a_cursor() {
    let samples = [
        0.5, 0.3, -0.05, -0.4, -0.2, 0.2, 0.6, 0.7, 0.4, -0.01, -0.3, -0.5,
    ];
    let mut session = session(&[]);
    session.project.add_track(wave(&samples));
    select(&mut session, (0.1, 0.8), &[0]);
    // At 10 Hz the edges reach no further than the sample they start at, 0.1 s and 0.7 s.
    assert_eq!(run(&mut session, "select.zero-crossings"), (0.1, 0.8));
    session.project.tracks[0].rate = 400;
    select(&mut session, (0.0025, 0.02), &[0]);
    assert_eq!(run(&mut session, "select.zero-crossings"), (0.005, 0.025));
    select(&mut session, (0.0175, 0.0175), &[0]);
    assert_eq!(run(&mut session, "select.zero-crossings"), (0.0225, 0.0225));
}
