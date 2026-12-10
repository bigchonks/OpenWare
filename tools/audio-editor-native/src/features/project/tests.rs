use crate::app::commands;
use crate::model::project::{Project, Track};
use crate::model::session::Session;
use crate::shared::json::Json;

/// A session whose project holds tone, ten frames at 10 Hz counting up from 0, unsaved, with 0.2
/// to 0.7 s of it selected.
fn unsaved() -> Session {
    let counting = (0..10).map(|frame| frame as f32).collect();
    let mut tone = Track::new("tone", 10, vec![counting]);
    tone.selected = true;
    let mut session = Session::new(commands(), None);
    session.project.add_track(tone);
    let selection = &mut session.project.selection;
    (selection.start, selection.end) = (0.2, 0.7);
    session
}

#[test]
fn a_saved_project_opens_again_as_it_was_saved() {
    let mut editor = unsaved();
    editor.run("edit.delete", &Json::Null).unwrap();
    let path = std::env::temp_dir().join("audio-editor-round-trip.audioproj");
    let path = ("path", path.to_string_lossy().as_ref().into());
    let options = ("options", Json::object([("format", "project".into())]));
    let saved = editor.run("save", &Json::object([path.clone(), options]));
    assert_eq!(saved, Ok(Json::from("tone.audioproj")));
    let clips = editor.project.tracks[0].clips.clone();
    editor.run("file.new", &Json::Null).unwrap();
    assert!(editor.project.tracks.is_empty());
    let file = Json::object([("name", "tone.audioproj".into()), path]);
    let files = Json::object([("files", Json::Array(vec![file]))]);
    editor.run("open", &files).unwrap();
    assert_eq!(editor.project.tracks[0].clips, clips);
    assert_eq!(editor.project.name, "tone");
    assert!(!editor.project.modified);
    let first = Json::object([("step", Json::Number(0.0))]);
    editor.run("history.go", &first).unwrap();
    assert_eq!(editor.project.tracks[0].clips, clips);
}

#[test]
fn new_and_close_ask_about_unsaved_changes_until_told_to_discard_them() {
    let mut editor = unsaved();
    editor.run("edit.copy", &Json::Null).unwrap();
    let asked = editor.run("file.new", &Json::Null);
    assert_eq!(asked, Err("Save changes to tone?".to_string()));
    let answer = |answer: &str| Json::object([("unsaved", answer.into())]);
    editor.run("file.close", &answer("cancel")).unwrap();
    assert_eq!(editor.project.tracks.len(), 1);
    editor.run("file.close", &answer("discard")).unwrap();
    assert!(editor.project.tracks.is_empty() && editor.project.clipboard.is_some());
}

#[test]
fn only_a_whole_project_file_reads_as_a_project() {
    let file = unsaved().project.to_file();
    assert!(Project::from_file(&file).is_some());
    assert!(Project::from_file(&file[..file.len() - 1]).is_none());
    assert!(Project::from_file(b"RIFF").is_none());
}
