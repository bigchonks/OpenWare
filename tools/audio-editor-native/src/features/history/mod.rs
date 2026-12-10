//! Undoing and redoing changes, and going back to any step in the history (audio.history).

mod dialog;
#[cfg(test)]
mod tests;
mod toolbar;

pub use dialog::history_dialog;
pub use toolbar::edit_buttons;

use crate::model::project::Project;
use crate::model::session::Command;
use crate::shared::json::Json;

pub const COMMANDS: [Command; 3] = [
    Command::new("history.undo", undo),
    Command::new("history.redo", redo),
    Command::new("history.go", go),
];

/// Goes back one step; with nothing to undo, nothing changes.
fn undo(project: &mut Project, _: &Json) -> Result<Json, String> {
    if let Some(step) = project.history.current.checked_sub(1) {
        project.go_to_step(step);
    }
    Ok(Json::Null)
}

/// Goes forward one step; with nothing to redo, nothing changes.
fn redo(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.go_to_step(project.history.current + 1);
    Ok(Json::Null)
}

/// Goes to the step at the `step` index, undoing or redoing the steps between.
fn go(project: &mut Project, args: &Json) -> Result<Json, String> {
    let step = args.get("step").and_then(Json::as_index);
    match step.filter(|step| project.go_to_step(*step)) {
        Some(_) => Ok(Json::Null),
        None => Err("The step chosen is not in the history.".to_string()),
    }
}
