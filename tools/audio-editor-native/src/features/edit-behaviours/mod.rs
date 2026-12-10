//! Choosing how editing treats selections, clips and labels (audio.edit-behaviours): the Tracks
//! Behaviors page of Preferences, which the editing features follow, typing that adds a label,
//! and the dialog that names a new label.

mod label_name;
#[cfg(test)]
mod tests;

pub use label_name::{label_name_dialog, name_new_labels, naming_label};

use crate::model::{project::Project, session::Command};
use crate::shared::json::Json;

pub const COMMANDS: [Command; 1] = [Command::new("label.type", type_text)];

/// Types `args`' text as the keyboard does while no text field has the focus: while Type to
/// create a label is checked and an audio track is selected, it adds a label holding the text at
/// the selection, as label.add does; otherwise nothing changes.
fn type_text(project: &mut Project, args: &Json) -> Result<Json, String> {
    let text = args.get("text").and_then(Json::as_str).unwrap_or_default();
    if project.types_labels() && !text.is_empty() {
        let span = (project.selection.start, project.selection.end);
        project.add_label(text, span);
    }
    Ok(Json::Null)
}
