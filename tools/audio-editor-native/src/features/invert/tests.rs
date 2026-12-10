use super::COMMANDS;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// Two tracks of 8 frames at 8 Hz counting up from 0.1, the first selected from 0.25 to 0.75 s.
fn counting() -> Session {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let frames: Vec<f32> = (1..=8).map(|frame| frame as f32 / 10.0).collect();
    for name in ["first", "second"] {
        let track = Track::new(name, 8, vec![frames.clone()]);
        session.project.tracks.push(track);
    }
    session.project.tracks[0].selected = true;
    session.project.selection.start = 0.25;
    session.project.selection.end = 0.75;
    session
}

fn samples(session: &Session, track: usize) -> Vec<f32> {
    let clip = &session.project.tracks[track].clips[0];
    clip.channels[0]
        .iter()
        .map(|sample| sample * 10.0)
        .collect()
}

#[test]
fn invert_negates_the_selected_samples_of_the_selected_tracks_as_one_step() {
    let mut session = counting();
    assert_eq!(session.run("effect.invert", &Json::Null), Ok(Json::Null));
    let inverted = [1.0, 2.0, -3.0, -4.0, -5.0, -6.0, 7.0, 8.0];
    let near = |actual: Vec<f32>, expected: &[f32]| {
        actual
            .iter()
            .zip(expected)
            .all(|(a, b)| (a - b).abs() < 1e-4)
    };
    assert!(
        near(samples(&session, 0), &inverted),
        "{:?}",
        samples(&session, 0)
    );
    let untouched: Vec<f32> = (1..=8).map(|frame| frame as f32).collect();
    assert!(near(samples(&session, 1), &untouched));
    let last = session.project.history.steps.last();
    assert_eq!(last.map(|step| step.name.as_str()), Some("Invert"));
}

#[test]
fn invert_without_audio_selected_asks_for_some_and_changes_nothing() {
    let mut session = counting();
    session.project.selection.end = 0.25;
    let before = session.project.tracks.clone();
    let refused = session.run("effect.invert", &Json::Null);
    assert!(refused.is_err_and(|text| text.starts_with("Select the audio for Invert")));
    assert_eq!(session.project.tracks, before);
}

#[test]
fn invert_has_no_settings_so_its_menu_item_applies_it_at_once() {
    assert!(super::INVERT.fields.is_empty());
    assert_eq!(super::INVERT.group, "Special");
}
