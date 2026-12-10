use super::COMMANDS;
use crate::app::commands;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// A session of one selected mono track of ten frames at 10 Hz, imported as its first change.
fn imported() -> Session {
    let mut editor = Session::new(commands(), None);
    let samples = (0..10).map(|frame| frame as f32).collect();
    let project = &mut editor.project;
    project.add_track(Track::new("tone", 10, vec![samples]));
    project.push_step("Import", "Imported tone.wav".to_string());
    project.tracks[0].selected = true;
    editor
}

/// Deletes `start` to `end` s.
fn delete(editor: &mut Session, start: f64, end: f64) {
    (editor.project.selection.start, editor.project.selection.end) = (start, end);
    editor.run("edit.delete", &Json::Null).unwrap();
}

fn run(editor: &mut Session, command: &str) {
    editor.run(command, &Json::Null).unwrap();
}

fn frames(editor: &Session) -> usize {
    let clips = editor.project.tracks[0].clips.iter();
    clips.map(|clip| clip.frames()).sum()
}

fn descriptions(editor: &Session) -> Vec<String> {
    let steps = editor.project.history.steps.iter();
    steps.map(|step| step.description.clone()).collect()
}

#[test]
fn the_history_commands_are_the_spec_ones() {
    let ids: Vec<&str> = COMMANDS.iter().map(|command| command.id).collect();
    assert_eq!(ids, ["history.undo", "history.redo", "history.go"]);
}

#[test]
fn undo_and_redo_move_through_a_deletion() {
    let mut editor = imported();
    delete(&mut editor, 0.2, 0.7);
    assert_eq!(frames(&editor), 5);
    run(&mut editor, "history.undo");
    assert_eq!(frames(&editor), 10);
    assert_eq!(editor.project.tracks[0].clips.len(), 1);
    run(&mut editor, "history.redo");
    assert_eq!(frames(&editor), 5);
}

#[test]
fn each_step_is_named_after_its_command_and_listed_by_what_it_did() {
    let mut editor = imported();
    delete(&mut editor, 0.25, 0.75);
    let deleted = "Deleted 0.50 seconds at t=0.25";
    let listed = ["Created new project", "Imported tone.wav", deleted];
    assert_eq!(descriptions(&editor), listed.map(String::from));
    let history = &editor.project.history;
    let undoes = history.undoes().map(|step| step.name.as_str());
    assert_eq!(undoes, Some("Delete"));
    assert!(history.redoes().is_none());
}

#[test]
fn undo_and_redo_are_disabled_with_nothing_to_undo_or_redo() {
    let mut editor = Session::new(commands(), None);
    let disabled = |editor: &Session| {
        let state = editor.state();
        let ids = state.get("disabled").map_or(&[][..], Json::as_array);
        let history = |id: &&Json| id.as_str().is_some_and(|id| id.starts_with("history."));
        Some(ids.iter().filter(history).cloned().collect::<Json>())
    };
    let both = Json::parse(r#"["history.undo", "history.redo"]"#).ok();
    assert_eq!(disabled(&editor), both);
    run(&mut editor, "history.undo");
    assert_eq!(editor.project.history.current, 0);
    editor = imported();
    run(&mut editor, "history.undo");
    assert_eq!(disabled(&editor), Json::parse(r#"["history.undo"]"#).ok());
}

#[test]
fn going_to_a_step_undoes_or_redoes_the_steps_between() {
    let mut editor = imported();
    delete(&mut editor, 0.0, 0.1);
    delete(&mut editor, 0.0, 0.1);
    let go = |editor: &mut Session, step: f64| {
        let args = Json::object([("step", Json::Number(step))]);
        editor.run("history.go", &args)
    };
    go(&mut editor, 1.0).unwrap();
    assert_eq!(frames(&editor), 10);
    go(&mut editor, 3.0).unwrap();
    assert_eq!(frames(&editor), 8);
    assert!(go(&mut editor, 4.0).is_err());
    assert_eq!(editor.project.history.current, 3);
}

#[test]
fn a_change_after_undoing_drops_the_steps_undone() {
    let mut editor = imported();
    delete(&mut editor, 0.0, 0.1);
    run(&mut editor, "history.undo");
    delete(&mut editor, 0.0, 0.5);
    assert_eq!(editor.project.history.steps.len(), 3);
    assert!(editor.project.history.redoes().is_none());
    assert_eq!(frames(&editor), 5);
}

#[test]
fn undo_keeps_the_selected_tracks_as_they_are() {
    let mut editor = imported();
    delete(&mut editor, 0.0, 0.1);
    editor.project.tracks[0].selected = false;
    run(&mut editor, "history.undo");
    assert!(!editor.project.tracks[0].selected);
}
