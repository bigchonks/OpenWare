use super::COMMANDS;
use crate::model::project::{Project, Track};
use crate::model::session::Session;
use crate::shared::{json::Json, mix};

/// A session at 10 Hz with a mono track gap of 3 s at 0.5 open and selected.
fn session() -> Session {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    session.project.rate = 10;
    let mut gap = Track::new("gap", 10, vec![vec![0.5; 30]]);
    gap.selected = true;
    session.project.add_track(gap);
    session
}

fn change(project: &mut Project, settings: &[(&str, Json)]) {
    let settings = Json::object(settings.iter().cloned());
    project.preferences.change(&settings).unwrap();
}

/// Records one second onto a new mono track from 0 s with Test Input playing `input`.
fn record_a_second(project: &mut Project, input: f32) {
    let track = project.add_recording_track(1);
    project.record(track, 0.0, Some((10, vec![vec![input; 10]])));
    project.advance(1.0);
    project.stop();
}

/// The loudest sample of what the playback device was sent during the last recording.
fn loudest_sent(project: &Project) -> f32 {
    let sent = mix::played(project, project.transport.sent, 10);
    sent.iter()
        .flatten()
        .fold(0.0, |loudest, sample| sample.abs().max(loudest))
}

fn hearing(session: &Session) -> bool {
    session
        .project
        .preferences
        .checked("hearOtherTracksWhileRecording")
}

#[test]
fn hear_other_tracks_is_on_at_first_and_switches_or_flips() {
    let mut session = session();
    assert!(hearing(&session));
    let off = Json::object([("on", Json::Bool(false))]);
    session.run("transport.hear-other-tracks", &off).unwrap();
    assert!(!hearing(&session));
    session
        .run("transport.hear-other-tracks", &Json::Null)
        .unwrap();
    assert!(hearing(&session));
}

#[test]
fn hear_other_tracks_refuses_an_on_that_is_not_true_or_false() {
    let mut session = session();
    for on in [Json::Null, Json::Number(1e9), "".into()] {
        let args = Json::object([("on", on)]);
        assert!(session.run("transport.hear-other-tracks", &args).is_err());
        assert!(hearing(&session));
    }
}

#[test]
fn recording_sends_the_other_tracks_only_while_hear_other_tracks_is_on() {
    let project = &mut session().project;
    record_a_second(project, 0.25);
    assert_eq!(loudest_sent(project), 0.5);
    assert_eq!(
        mix::played(project, project.transport.sent, 10)[0].len(),
        10
    );
    change(
        project,
        &[("hearOtherTracksWhileRecording", Json::Bool(false))],
    );
    record_a_second(project, 0.25);
    assert_eq!(loudest_sent(project), 0.0);
    change(project, &[("audibleInputMonitoring", Json::Bool(true))]);
    record_a_second(project, 0.25);
    assert_eq!(loudest_sent(project), 0.25);
}

#[test]
fn a_custom_track_name_joins_its_parts_with_underscores() {
    let project = &mut session().project;
    change(
        project,
        &[
            ("customTrackName", Json::Bool(true)),
            ("with", "Take".into()),
            ("trackNumber", Json::Bool(true)),
        ],
    );
    record_a_second(project, 0.25);
    assert_eq!(project.tracks[1].name, "Take_2");
    change(project, &[("trackNumber", Json::Bool(false))]);
    project.add_recording_track(1);
    assert_eq!(project.tracks[2].name, "Take");
    change(project, &[("customTrackName", Json::Bool(false))]);
    project.add_recording_track(1);
    assert_eq!(project.tracks[3].name, "Audio 1");
}

#[test]
fn record_on_a_new_track_passes_over_the_selected_track() {
    let project = &mut session().project;
    assert_eq!(project.recording_track(1), 0);
    change(project, &[("recordOnANewTrack", Json::Bool(true))]);
    assert_eq!(project.recording_track(1), 1);
    assert_eq!(project.tracks[1].name, "Audio 1");
}

#[test]
fn sound_activated_recording_leaves_out_input_below_the_level() {
    let project = &mut session().project;
    let settings = [
        ("soundActivatedRecording", Json::Bool(true)),
        ("soundActivationLevel", Json::Number(-6.0)),
    ];
    change(project, &settings);
    record_a_second(project, 0.25);
    assert!(project.tracks[1].clips.is_empty());
    record_a_second(project, 0.75);
    assert_eq!(project.tracks[2].clips[0].channels, [vec![0.75; 10]]);
}

#[test]
fn input_the_device_dropped_is_marked_by_dropout_labels() {
    let project = &mut session().project;
    project.record(0, 1.0, None);
    let take = project.recording.as_mut().unwrap();
    take.add(&[vec![0.25; 5]]);
    take.mark_dropouts(&[(0, 5)]);
    project.stop();
    let dropouts = project.tracks.last().unwrap();
    assert_eq!(dropouts.name, "Dropouts");
    let labels = dropouts.labels.as_ref().unwrap();
    assert_eq!(labels[0].name(), "Dropout, 1.500 to 2.000 s");
}
