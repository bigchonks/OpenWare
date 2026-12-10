use super::COMMANDS;
use crate::model::project::{Project, Track};
use crate::model::{label::Label, session::Session};
use crate::shared::{json::Json, mix};

fn run(session: &mut Session, args: &str) -> Result<Json, String> {
    let args = Json::parse(args).unwrap();
    session.run("preferences.set", &args)
}

#[test]
fn settings_change_and_are_kept_for_the_next_project() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let set = r#"{"defaultAudioTrackName": "Voice", "shortSeekPeriod": 2, "microFades": true}"#;
    assert_eq!(run(&mut session, set), Ok(Json::Null));
    let mut next = Project::default();
    assert_eq!(next.preferences.text("defaultAudioTrackName"), "Voice");
    assert_eq!(next.preferences.seek_period(false), 2.0);
    assert_eq!(next.preferences.seek_period(true), 15.0);
    assert!(next.preferences.checked("microFades"));
    next.add_new_track(1);
    next.add_new_track(1);
    let names: Vec<&str> = next
        .tracks
        .iter()
        .map(|track| track.name.as_str())
        .collect();
    assert_eq!(names, ["Voice 1", "Voice 2"]);
}

#[test]
fn a_value_that_does_not_fit_changes_nothing() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let set = r#"{"shortSeekPeriod": 3, "defaultSampleFormat": "pcm8"}"#;
    assert!(run(&mut session, set).is_err());
    assert!(run(&mut session, r#"{"noSuchSetting": 1}"#).is_err());
    assert!(
        run(
            &mut session,
            r#"{"shortSeekPeriod": 3, "projectSampleRate": 1234}"#
        )
        .is_err()
    );
    assert_eq!(session.project.preferences.seek_period(false), 1.0);
    assert_eq!(session.project.rate, 44100);
}

#[test]
fn project_sample_rate_sets_the_rate_of_the_project_and_numbers_fit_their_range() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let set = r#"{"projectSampleRate": 48000, "longSeekPeriod": 9999, "bufferLength": 20.4}"#;
    assert_eq!(run(&mut session, set), Ok(Json::Null));
    assert_eq!(session.project.rate, 48000);
    assert!(session.project.modified);
    let preferences = &session.project.preferences;
    assert_eq!(preferences.number("longSeekPeriod"), 600.0);
    assert_eq!(preferences.number("bufferLength"), 20.0);
    assert_eq!(preferences.values().get("projectSampleRate"), None);
}

#[test]
fn new_tracks_take_the_default_format_scale_and_rate() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let set = r#"{"defaultSampleFormat": "pcm16", "defaultWaveformScale": "linear-db",
        "defaultSampleRate": 22050}"#;
    assert_eq!(run(&mut session, set), Ok(Json::Null));
    let mut project = Project::default();
    assert_eq!(project.rate, 22050);
    let added = project.add_new_track(2);
    let track = &project.tracks[added];
    assert_eq!((track.format.id, track.scale.kind), ("pcm16", "linear-db"));
}

/// A project of a selected label track holding Verse from 1 to 2 s, with `settings` set.
fn labelled(settings: &str) -> Project {
    let mut project = Project::default();
    project
        .preferences
        .change(&Json::parse(settings).unwrap())
        .unwrap();
    let mut track = Track::label_track("Labels", 44100);
    track.labels = Some(vec![Label::new("Verse", (1.0, 2.0))]);
    track.selected = true;
    project.tracks.push(track);
    project
}

#[test]
fn a_label_the_selection_snaps_to_is_retained_only_while_its_setting_is_on() {
    let retain = r#"{"retainLabelsIfSelectionSnapsToALabel": true}"#;
    let mut project = labelled(retain);
    assert!(project.snapped_labels((1.0, 1.5)).is_empty());
    let snapped = project.snapped_labels((1.0, 2.0));
    project.tracks[0].remove(1.0, 2.0);
    project.retain_labels(snapped, Some(1.0));
    assert_eq!(
        project.tracks[0].labels,
        Some(vec![Label::new("Verse", (1.0, 1.0))])
    );
    let project = labelled(r#"{"retainLabelsIfSelectionSnapsToALabel": false}"#);
    assert!(project.snapped_labels((1.0, 2.0)).is_empty());
}

#[test]
fn the_extended_label_style_adds_a_line_of_frequencies() {
    let project = labelled(r#"{"exportedLabelStyle": "extended"}"#);
    let file = project.labels_file(Some("labels.txt")).unwrap();
    let text = String::from_utf8(file).unwrap();
    assert_eq!(
        text,
        "1.000000\t2.000000\tVerse\n\\\t-1.000000\t-1.000000\n"
    );
}

#[test]
fn auto_fit_shares_the_height_and_half_wave_shows_collapsed_tracks_from_zero() {
    let mut project =
        labelled(r#"{"autoFitTrackHeight": true, "halfWaveDisplayWhenCollapsed": true}"#);
    project.view.height = 456.0;
    project.add_new_track(1);
    project.tracks[0].collapsed = true;
    project.auto_fit();
    assert_eq!(project.tracks[1].height, 400.0);
    let collapsed = &project.tracks[0];
    assert_eq!(project.drawn_scale(collapsed).bottom, 0.0);
    assert_eq!(project.drawn_scale(&project.tracks[1]).bottom, -1.0);
}

#[test]
fn micro_fades_fade_playback_in_and_out() {
    let mut project = Project::default();
    project.add_track(Track::new("tone", 1000, vec![vec![1.0; 1000]]));
    let played = |project: &Project| mix::played(project, (0.0, 1.0), 1000)[0].clone();
    assert_eq!(played(&project)[0], 1.0);
    project
        .preferences
        .change(&Json::parse(r#"{"microFades": true}"#).unwrap())
        .unwrap();
    let faded = played(&project);
    assert_eq!((faded[0], faded[999], faded[500]), (0.0, 0.0, 1.0));
}
