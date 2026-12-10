use super::COMMANDS;
use crate::model::project::{Clip, Track};
use crate::model::session::Session;
use crate::shared::json::Json;

/// A session holding one selected mono track at 4 Hz with a clip at each start of `clips`, holding
/// its samples, and `start` to `end` selected.
fn session(clips: &[(f64, &[f32])], (start, end): (f64, f64)) -> Session {
    let mut track = Track::empty("steps", 4, 1);
    track.selected = true;
    track.clips = clips
        .iter()
        .map(|&(start, samples)| Clip::new("steps".to_string(), start, vec![samples.to_vec()]))
        .collect();
    let mut session = Session::new(COMMANDS.to_vec(), None);
    session.project.selection.start = start;
    session.project.selection.end = end;
    session.project.tracks = vec![track];
    session
}

/// Each clip of the track as its start and samples, in time order, after Reverse.
fn reversed(session: &mut Session) -> Vec<(f64, Vec<f32>)> {
    assert_eq!(session.run("effect.reverse", &Json::Null), Ok(Json::Null));
    let clips = &session.project.tracks[0].clips;
    let clip = |clip: &Clip| (clip.start, clip.channels[0].clone());
    clips.iter().map(clip).collect()
}

#[test]
fn reverse_plays_the_whole_selected_clip_backwards_as_one_step() {
    let mut session = session(&[(0.0, &[1.0, 2.0, 3.0, 4.0])], (0.0, 1.0));
    let clips = reversed(&mut session);
    assert_eq!(clips, [(0.0, vec![4.0, 3.0, 2.0, 1.0])]);
    let last = session.project.history.steps.last();
    assert_eq!(last.map(|step| step.name.as_str()), Some("Reverse"));
}

#[test]
fn reverse_inside_a_clip_splits_it_at_the_selection_and_reverses_only_that() {
    let samples = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0];
    let mut session = session(&[(0.0, &samples)], (0.25, 1.0));
    let clips = reversed(&mut session);
    let expected = [
        (0.0, vec![1.0]),
        (0.25, vec![4.0, 3.0, 2.0]),
        (1.0, vec![5.0, 6.0]),
    ];
    assert_eq!(clips, expected);
}

#[test]
fn reverse_mirrors_the_places_of_the_clips_in_the_selection() {
    let clips = [(0.25, &[1.0, 2.0][..]), (1.5, &[3.0][..])];
    let mut session = session(&clips, (0.0, 2.0));
    let expected = [(0.25, vec![3.0]), (1.25, vec![2.0, 1.0])];
    assert_eq!(reversed(&mut session), expected);
}

#[test]
fn reverse_without_audio_selected_asks_for_some_and_changes_nothing() {
    let mut session = session(&[(0.0, &[1.0, 2.0])], (0.5, 0.5));
    let before = session.project.tracks.clone();
    let refused = session.run("effect.reverse", &Json::Null);
    assert!(refused.is_err_and(|text| text.starts_with("Select the audio for Reverse")));
    assert_eq!(session.project.tracks, before);
    assert!(super::REVERSE.fields.is_empty() && super::REVERSE.group == "Special");
}
