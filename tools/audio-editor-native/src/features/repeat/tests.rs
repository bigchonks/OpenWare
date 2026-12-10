use super::{COMMANDS, REPEAT};
use crate::model::project::{Clip, Track};
use crate::model::session::Session;
use crate::shared::json::Json;

/// A session whose one track, at 4 Hz and selected, holds the samples 1 to 4 in a clip from 0 s
/// and a later clip of one sample at 2 s, with `selected` selected.
fn steps(selected: (f64, f64)) -> Session {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let project = &mut session.project;
    project.add_track(Track::new("steps", 4, vec![vec![1.0, 2.0, 3.0, 4.0]]));
    let later = Clip::new("later".to_string(), 2.0, vec![vec![9.0]]);
    project.tracks[0].clips.push(later);
    project.tracks[0].selected = true;
    (project.selection.start, project.selection.end) = selected;
    session
}

/// Each clip of the track as its start and samples, in time order, after Repeat with `repeats`.
fn repeated(session: &mut Session, repeats: f64) -> Vec<(f64, Vec<f32>)> {
    let args = Json::object([("numberOfRepeatsToAdd", Json::Number(repeats))]);
    assert_eq!(session.run("effect.repeat", &args), Ok(Json::Null));
    let clip = |clip: &Clip| (clip.start, clip.channels[0].clone());
    session.project.tracks[0].clips.iter().map(clip).collect()
}

#[test]
fn repeat_adds_copies_to_the_clip_after_the_selection_and_selects_them_too() {
    let mut session = steps((0.0, 1.0));
    let clips = repeated(&mut session, 2.0);
    let three_times = [1.0, 2.0, 3.0, 4.0].repeat(3);
    assert_eq!(clips, [(0.0, three_times), (4.0, vec![9.0])]);
    let selection = &session.project.selection;
    assert_eq!((selection.start, selection.end), (0.0, 3.0));
    let last = session.project.history.steps.last();
    assert_eq!(last.map(|step| step.name.as_str()), Some("Repeat"));
}

#[test]
fn repeat_inside_a_clip_inserts_the_copy_there_and_moves_later_audio_right() {
    let mut session = steps((0.25, 0.75));
    let clips = repeated(&mut session, 1.0);
    let expected = [(0.0, vec![1.0, 2.0, 3.0, 2.0, 3.0, 4.0]), (2.5, vec![9.0])];
    assert_eq!(clips, expected);
    assert_eq!(session.project.selection.end, 1.25);
}

#[test]
fn the_dialog_adds_one_whole_repeat_by_default_and_shows_the_new_length() {
    let session = steps((0.0, 1.0));
    let project = &session.project;
    let defaults = REPEAT.defaults();
    assert_eq!(
        defaults.get("numberOfRepeatsToAdd"),
        Some(&Json::Number(1.0))
    );
    let typed = Json::object([("numberOfRepeatsToAdd", Json::Number(2.4))]);
    let settings = REPEAT.settings(project, None, &typed);
    assert_eq!(
        settings.get("numberOfRepeatsToAdd"),
        Some(&Json::Number(2.0))
    );
    let note = REPEAT.note.map(|note| note(project, &settings));
    let lengths = "Current selection length: 00:00:01.000\nNew selection length: 00:00:03.000";
    assert_eq!(note.as_deref(), Some(lengths));
    assert_eq!(REPEAT.group, "Special");
}

#[test]
fn repeats_that_would_make_the_audio_too_long_are_refused_and_change_nothing() {
    let mut session = steps((0.0, 1.0));
    let before = session.project.tracks.clone();
    let args = Json::object([("numberOfRepeatsToAdd", Json::Number(1e9))]);
    let refused = session.run("effect.repeat", &args);
    assert!(refused.is_err_and(|text| text.contains("too long")));
    assert_eq!(session.project.tracks, before);
}
