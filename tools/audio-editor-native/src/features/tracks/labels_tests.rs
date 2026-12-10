use super::tests::{names, run, selected, tracks};
use crate::model::label::Label;
use crate::model::project::{Project, Track};
use crate::model::session::Session;
use crate::model::transport::State;
use crate::shared::json::Json;

/// The labels of `track`, as the interface names them.
fn label_names(track: &Track) -> Vec<String> {
    track.labels.iter().flatten().map(Label::name).collect()
}

/// The labels of the track at `index` of `session`, as the interface names them.
fn spans(session: &Session, index: usize) -> Vec<String> {
    label_names(&session.project.tracks[index])
}

/// Selects `start` to `end` on the first track alone, then adds a label reading `text` there.
fn add_at(session: &mut Session, (start, end): (f64, f64), text: &str) {
    let selected = &mut session.project.selection;
    (selected.start, selected.end) = (start, end);
    for (index, track) in session.project.tracks.iter_mut().enumerate() {
        track.selected = index == 0;
    }
    let args = format!("{{\"text\": \"{text}\"}}");
    assert_eq!(run(session, "label.add", &args), Ok(Json::Null));
}

/// A label track holding a label reading each of `marks` at its time.
fn label_track(marks: &[(&str, f64, f64)]) -> Track {
    let mut track = Track::label_track("Labels 1", 10);
    let label = |&(text, start, end): &(&str, f64, f64)| Label::new(text, (start, end));
    track.labels = Some(marks.iter().map(label).collect());
    track
}

#[test]
fn adding_makes_labels_1_below_the_audio_and_keeps_the_labels_in_time_order() {
    let mut session = tracks(&["tone"]);
    add_at(&mut session, (0.5, 0.5), "Mark");
    assert_eq!(names(&session), ["tone", "Labels 1"]);
    assert_eq!(
        selected(&session),
        [true, true],
        "the label track is selected"
    );
    add_at(&mut session, (0.2, 0.4), "Intro");
    assert_eq!(
        names(&session),
        ["tone", "Labels 1"],
        "no second label track"
    );
    assert_eq!(
        spans(&session, 1),
        ["Intro, 0.200 to 0.400 s", "Mark, 0.500 s"]
    );
    let undo = session
        .project
        .history
        .undoes()
        .map(|step| step.name.clone());
    assert_eq!(undo.as_deref(), Some("Add Label"));
}

#[test]
fn adding_goes_to_the_selected_label_track_else_the_first() {
    let mut session = tracks(&["tone"]);
    for _ in 0..2 {
        assert_eq!(
            run(&mut session, "tracks.add-label", "null"),
            Ok(Json::Null)
        );
    }
    assert_eq!(names(&session), ["tone", "Labels 1", "Labels 2"]);
    assert_eq!(selected(&session), [false, false, true], "selected alone");
    assert_eq!(run(&mut session, "label.add", "null"), Ok(Json::Null));
    assert_eq!(spans(&session, 2), [", 0.000 s"], "an empty point label");
    add_at(&mut session, (0.3, 0.3), "First");
    assert_eq!(spans(&session, 1), ["First, 0.300 s"]);
}

#[test]
fn setting_changes_text_and_times_and_a_drag_past_the_end_swaps_them() {
    let mut session = tracks(&["tone"]);
    add_at(&mut session, (0.2, 0.4), "Intro");
    add_at(&mut session, (0.5, 0.5), "Mark");
    let steps = session.project.history.steps.len();
    let moved = r#"{"track": 1, "label": 1, "start": 0.1, "end": 0.1, "text": "Start"}"#;
    assert_eq!(run(&mut session, "label.set", moved), Ok(Json::Null));
    assert_eq!(
        spans(&session, 1),
        ["Start, 0.100 s", "Intro, 0.200 to 0.400 s"]
    );
    let swapped = r#"{"track": 1, "label": 1, "start": 0.6}"#;
    assert_eq!(run(&mut session, "label.set", swapped), Ok(Json::Null));
    assert_eq!(spans(&session, 1)[1], "Intro, 0.400 to 0.600 s");
    assert_eq!(session.project.history.steps.len(), steps + 2);
    let same = r#"{"track": 1, "label": 0, "text": "Start"}"#;
    assert_eq!(run(&mut session, "label.set", same), Ok(Json::Null));
    assert_eq!(
        session.project.history.steps.len(),
        steps + 2,
        "no change, no step"
    );
    assert!(run(&mut session, "label.set", r#"{"track": 0, "label": 0}"#).is_err());
    assert!(run(&mut session, "label.set", r#"{"track": 1, "label": 5}"#).is_err());
}

#[test]
fn a_label_at_playback_needs_playing_and_marks_the_play_head() {
    let mut session = tracks(&["tone"]);
    let args = r#"{"text": "Here"}"#;
    assert_eq!(
        run(&mut session, "label.add-at-playback", args),
        Ok(Json::Null)
    );
    assert_eq!(names(&session), ["tone"], "nothing while stopped");
    let transport = &mut session.project.transport;
    (transport.state, transport.position) = (State::Playing, 0.75);
    assert_eq!(
        run(&mut session, "label.add-at-playback", args),
        Ok(Json::Null)
    );
    assert_eq!(spans(&session, 1), ["Here, 0.750 s"]);
}

#[test]
fn next_and_previous_select_label_times_and_wrap_around() {
    let mut session = tracks(&["tone"]);
    session
        .project
        .tracks
        .push(label_track(&[("Intro", 0.2, 0.4), ("Mark", 0.7, 0.7)]));
    let time = |session: &Session| {
        (
            session.project.selection.start,
            session.project.selection.end,
        )
    };
    let expected = [
        ("select.next-label", (0.2, 0.4)),
        ("select.next-label", (0.7, 0.7)),
        ("select.next-label", (0.2, 0.4)),
        ("select.previous-label", (0.7, 0.7)),
        ("select.previous-label", (0.2, 0.4)),
    ];
    for (command, span) in expected {
        assert_eq!(run(&mut session, command, "null"), Ok(Json::Null));
        assert_eq!(time(&session), span, "after {command}");
    }
}

#[test]
fn cutting_time_closes_up_labels_and_leaving_a_gap_keeps_them_in_place() {
    let marks = [
        ("Inside", 0.25, 0.3),
        ("Across", 0.3, 0.5),
        ("After", 0.8, 0.9),
    ];
    let mut track = label_track(&marks);
    track.remove(0.2, 0.4);
    assert_eq!(
        label_names(&track),
        ["Across, 0.200 to 0.300 s", "After, 0.600 to 0.700 s"]
    );
    let mut track = label_track(&marks);
    track.lift(0.2, 0.4);
    assert_eq!(
        label_names(&track),
        ["Across, 0.400 to 0.500 s", "After, 0.800 to 0.900 s"]
    );
    let mut track = label_track(&[("Long", 0.1, 0.9)]);
    track.remove(0.2, 0.4);
    assert_eq!(label_names(&track), ["Long, 0.100 to 0.700 s"]);
}

#[test]
fn a_copy_keeps_the_labels_inside_and_a_paste_moves_the_later_ones() {
    let track = label_track(&[
        ("Point", 0.3, 0.3),
        ("Region", 0.35, 0.6),
        ("Late", 0.8, 0.8),
    ]);
    let copy = track.copy(0.2, 0.4);
    assert_eq!(
        label_names(&copy),
        ["Point, 0.300 s", "Region, 0.350 to 0.400 s"]
    );
    let mut pasted = label_track(&[("Before", 0.1, 0.1), ("Held", 0.4, 0.6), ("Late", 0.8, 0.8)]);
    pasted.insert(0.5, &copy, (0.2, 0.4));
    let expected = [
        "Before, 0.100 s",
        "Held, 0.400 to 0.800 s",
        "Point, 0.600 s",
    ];
    assert_eq!(label_names(&pasted)[..3], expected);
    assert_eq!(
        label_names(&pasted)[3..],
        ["Region, 0.650 to 0.700 s", "Late, 1.000 s"]
    );
}

#[test]
fn the_project_file_and_the_state_keep_label_tracks() {
    let mut project = Project::default();
    project.add_track(label_track(&[("Intro", 0.2, 0.2), ("Verse", 0.5, 0.8)]));
    let opened = Project::from_file(&project.to_file());
    assert_eq!(
        opened.map(|opened| opened.tracks),
        Some(project.tracks.clone())
    );
    let mut session = tracks(&[]);
    session.project = project;
    let state = session.state();
    let track = state
        .get("tracks")
        .map(Json::as_array)
        .and_then(<[Json]>::first);
    assert_eq!(
        track.and_then(|track| track.get("kind")),
        Some(&Json::from("label"))
    );
    let labels = track
        .and_then(|track| track.get("labels"))
        .map(Json::as_array);
    let verse = labels.and_then(|labels| labels.get(1)).cloned();
    assert_eq!(
        verse.as_ref().and_then(Label::read),
        Some(Label::new("Verse", (0.5, 0.8)))
    );
}
