use super::COMMANDS;
use crate::model::preferences::CUT_LINES;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// An editor of one selected mono track named tone at 10 Hz, whose samples count its frames from
/// 0 to 9, with `start` to `end` s selected.
fn editor(start: f64, end: f64) -> Session {
    let samples = (0..10).map(|frame| frame as f32).collect();
    let mut editor = Session::new(COMMANDS.to_vec(), None);
    editor
        .project
        .add_track(Track::new("tone", 10, vec![samples]));
    editor.project.tracks[0].selected = true;
    select(&mut editor, start, end);
    editor
}

fn select(editor: &mut Session, start: f64, end: f64) {
    (editor.project.selection.start, editor.project.selection.end) = (start, end);
}

fn press(editor: &mut Session, commands: &[&str]) {
    for command in commands {
        editor.run(command, &Json::Null).unwrap();
    }
}

/// The clips of the track at `index`, each as its first frame on the timeline and its samples.
fn clips(editor: &Session, index: usize) -> Vec<(i64, Vec<f32>)> {
    let clips = editor.project.tracks[index].clips.iter();
    let frame = |start: f64| (start * 10.0).round() as i64;
    clips
        .map(|clip| (frame(clip.start), clip.channels[0].clone()))
        .collect()
}

fn frames(numbers: &[u8]) -> Vec<f32> {
    numbers.iter().map(|&frame| f32::from(frame)).collect()
}

#[test]
fn delete_closes_up_and_keeps_a_clip_boundary_at_the_cut() {
    let mut editor = editor(0.2, 0.5);
    press(&mut editor, &["edit.delete"]);
    let after = vec![(0, frames(&[0, 1])), (2, frames(&[5, 6, 7, 8, 9]))];
    assert_eq!(clips(&editor, 0), after);
    let selection = editor.project.selection;
    assert_eq!((selection.start, selection.end), (0.2, 0.2));
}

#[test]
fn cut_audio_pasted_at_a_clip_edge_joins_the_clip() {
    let mut editor = editor(0.0, 0.5);
    press(&mut editor, &["edit.cut"]);
    assert_eq!(clips(&editor, 0), vec![(0, frames(&[5, 6, 7, 8, 9]))]);
    let clipboard = r#"{"length": 0.5, "tracks": ["wave"]}"#;
    assert_eq!(
        editor.state().get("clipboard"),
        Json::parse(clipboard).ok().as_ref()
    );
    select(&mut editor, 0.5, 0.5);
    press(&mut editor, &["edit.paste"]);
    let joined = frames(&[5, 6, 7, 8, 9, 0, 1, 2, 3, 4]);
    assert_eq!(clips(&editor, 0), vec![(0, joined)]);
}

#[test]
fn paste_inside_a_clip_joins_it_and_moves_the_rest_of_it_right() {
    let mut editor = editor(0.0, 1.0);
    press(&mut editor, &["edit.copy"]);
    select(&mut editor, 0.5, 0.5);
    press(&mut editor, &["edit.paste"]);
    let first = [0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    let joined = frames(&[&first[..], &[5, 6, 7, 8, 9]].concat());
    assert_eq!(clips(&editor, 0), vec![(0, joined)]);
    let selection = editor.project.selection;
    assert_eq!((selection.start, selection.end), (0.5, 1.5));
}

#[test]
fn paste_replaces_the_selected_time() {
    let mut editor = editor(0.0, 0.2);
    press(&mut editor, &["edit.copy"]);
    select(&mut editor, 0.5, 0.8);
    press(&mut editor, &["edit.paste"]);
    let replaced = frames(&[0, 1, 2, 3, 4, 0, 1, 8, 9]);
    assert_eq!(clips(&editor, 0), vec![(0, replaced)]);
}

#[test]
fn paste_in_empty_space_makes_a_new_clip() {
    let mut editor = editor(0.0, 0.3);
    press(&mut editor, &["edit.cut"]);
    select(&mut editor, 1.0, 1.0);
    press(&mut editor, &["edit.paste"]);
    let new = (10, frames(&[0, 1, 2]));
    assert_eq!(
        clips(&editor, 0),
        vec![(0, frames(&[3, 4, 5, 6, 7, 8, 9])), new]
    );
}

#[test]
fn with_only_the_cursor_nothing_changes() {
    let mut editor = editor(0.5, 0.5);
    let before = editor.project.clone();
    press(&mut editor, &["edit.cut", "edit.copy", "edit.delete"]);
    press(&mut editor, &["edit.paste", "edit.duplicate"]);
    assert_eq!(editor.project, before);
}

#[test]
fn duplicate_copies_the_selected_audio_to_a_new_track_at_the_same_time() {
    let mut editor = editor(0.2, 0.5);
    press(&mut editor, &["edit.duplicate"]);
    let names: Vec<_> = editor.project.tracks.iter().map(|t| &t.name).collect();
    assert_eq!(names, ["tone", "tone"]);
    assert_eq!(clips(&editor, 1), vec![(2, frames(&[2, 3, 4]))]);
    assert_eq!(
        clips(&editor, 0),
        vec![(0, frames(&[0, 1, 2, 3, 4, 5, 6, 7, 8, 9]))]
    );
    assert!(!editor.project.tracks[1].selected);
}

#[test]
fn mono_audio_pasted_into_a_stereo_track_sounds_in_both_channels() {
    let mut editor = editor(0.0, 0.2);
    press(&mut editor, &["edit.copy"]);
    let stereo = Track::new("stereo", 10, vec![vec![9.0; 2], vec![8.0; 2]]);
    editor.project.tracks = vec![Track {
        selected: true,
        ..stereo
    }];
    select(&mut editor, 1.0, 1.0);
    press(&mut editor, &["edit.paste"]);
    let pasted = &editor.project.tracks[0].clips[1];
    assert_eq!(pasted.channels, [frames(&[0, 1]), frames(&[0, 1])]);
}

/// Checks Preferences' setting `key`.
fn check(editor: &mut Session, key: &str) {
    let changes = Json::object([(key, Json::Bool(true))]);
    editor.project.preferences.change(&changes).unwrap();
}

#[test]
fn while_editing_moves_other_clips_removing_closes_up_behind_the_selection() {
    let mut whole = editor(0.0, 0.3);
    whole.project.tracks[0].lift(0.3, 0.6);
    check(&mut whole, "editingAClipCanMoveOtherClips");
    press(&mut whole, &["edit.delete"]);
    assert_eq!(clips(&whole, 0), [(0, frames(&[6, 7, 8, 9]))]);
    let mut inside = editor(0.1, 0.2);
    inside.project.tracks[0].lift(0.3, 0.6);
    check(&mut inside, "editingAClipCanMoveOtherClips");
    press(&mut inside, &["edit.cut"]);
    let moved = [
        (0, frames(&[0])),
        (1, frames(&[2])),
        (5, frames(&[6, 7, 8, 9])),
    ];
    assert_eq!(clips(&inside, 0), moved);
}

#[test]
fn while_pasting_new_clips_the_pasted_audio_stays_a_clip_of_its_own() {
    let mut editor = editor(0.0, 1.0);
    check(&mut editor, "alwaysPasteAudioAsNewClips");
    press(&mut editor, &["edit.copy"]);
    select(&mut editor, 0.5, 0.5);
    press(&mut editor, &["edit.paste"]);
    let all: Vec<u8> = (0..10).collect();
    let pasted = [
        (0, frames(&[0, 1, 2, 3, 4])),
        (5, frames(&all)),
        (15, frames(&[5, 6, 7, 8, 9])),
    ];
    assert_eq!(clips(&editor, 0), pasted);
}

#[test]
fn cut_leaves_a_cut_line_holding_the_audio_only_while_cut_lines_are_enabled() {
    let mut without = editor(0.2, 0.5);
    press(&mut without, &["edit.cut"]);
    assert!(without.project.tracks[0].cut_lines.is_empty());
    let mut with = editor(0.2, 0.5);
    let enabled = Json::object([(CUT_LINES, Json::Bool(true))]);
    with.project.preferences.change(&enabled).unwrap();
    press(&mut with, &["edit.cut"]);
    let line = &with.project.tracks[0].cut_lines[0];
    assert_eq!((line.at, line.span), (0.2, (0.2, 0.5)));
    assert_eq!(line.piece.clips[0].channels[0], frames(&[2, 3, 4]));
}
