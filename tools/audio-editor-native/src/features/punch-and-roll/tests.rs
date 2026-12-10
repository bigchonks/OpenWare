use super::COMMANDS;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::model::transport::State;
use crate::shared::{json::Json, mix};

/// A 10 Hz session recording mono from a Test Input that plays full scale, with a track of 5 s
/// at half scale selected and the cursor at 2 s after a selection to 3 s, and `settings` changed
/// on the Recording page.
fn punching(settings: &[(&'static str, f64)]) -> Session {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    session.devices.input = Some((10, vec![vec![1.0; 10]]));
    (session.devices.channels, session.project.rate) = (1, 10);
    let mut track = Track::new("take", 10, vec![vec![0.5; 50]]);
    track.selected = true;
    session.project.add_track(track);
    let selection = &mut session.project.selection;
    (selection.start, selection.end) = (2.0, 3.0);
    let number = |&(key, value): &(&'static str, f64)| (key, Json::Number(value));
    let settings = Json::object(settings.iter().map(number));
    session.project.preferences.change(&settings).unwrap();
    session
}

/// Runs Punch and Roll Record, as Shift+D does.
fn punch_in(session: &mut Session) {
    let punched = session.run("transport.punch-and-roll", &Json::Null);
    assert_eq!(punched, Ok(Json::Null));
}

/// The start of each clip of the first track, with its first channel's samples.
fn clips(session: &Session) -> Vec<(f64, Vec<f32>)> {
    let clips = session.project.tracks[0].clips.iter();
    clips
        .map(|clip| (clip.start, clip.channels[0].clone()))
        .collect()
}

#[test]
fn punching_in_plays_the_pre_roll_then_replaces_what_follows_the_cursor() {
    let mut session = punching(&[("preRoll", 1.0), ("crossfade", 200.0)]);
    punch_in(&mut session);
    let project = &mut session.project;
    assert_eq!(project.transport.state, State::Recording);
    assert_eq!(project.transport.position, 1.0);
    assert_eq!(project.selection.end, 2.0);
    project.advance(0.5);
    assert!(project.recording.as_ref().unwrap().channels[0].is_empty());
    project.advance(1.5);
    project.stop();
    let mut recorded = vec![0.5, 0.75];
    recorded.extend([1.0; 8]);
    assert_eq!(clips(&session), [(0.0, vec![0.5; 20]), (2.0, recorded)]);
}

#[test]
fn the_pre_roll_starts_at_the_project_start_when_that_is_nearer() {
    let mut session = punching(&[]);
    punch_in(&mut session);
    assert_eq!(session.project.transport.position, 0.0);
    assert_eq!(session.project.transport.sent, (0.0, 0.0));
}

#[test]
fn only_the_pre_roll_of_the_punched_track_plays() {
    let mut session = punching(&[("preRoll", 1.0)]);
    punch_in(&mut session);
    let sent = mix::played(&session.project, (1.0, 3.0), 10);
    let (before, after) = sent[0].split_at(10);
    assert!(before.iter().all(|sample| *sample > 0.0));
    assert!(after.iter().all(|sample| *sample == 0.0));
}

#[test]
fn stopping_during_the_pre_roll_keeps_the_track() {
    let mut session = punching(&[]);
    punch_in(&mut session);
    session.project.advance(1.0);
    session.project.stop();
    assert_eq!(clips(&session), [(0.0, vec![0.5; 50])]);
}

#[test]
fn punching_in_needs_a_selected_track_of_recording_channels() {
    let mut session = punching(&[]);
    session.devices.channels = 2;
    let refused = session.run("transport.punch-and-roll", &Json::Null);
    assert_eq!(
        refused.unwrap_err(),
        "Select a stereo audio track to punch in on."
    );
    assert_eq!(session.project.transport.state, State::Stopped);
}
