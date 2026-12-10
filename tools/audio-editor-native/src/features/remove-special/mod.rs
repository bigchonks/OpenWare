//! Cutting or deleting audio leaving a gap, silencing it, and trimming the selected tracks to the
//! selection (audio.remove-special).

#[cfg(test)]
mod tests;

use crate::model::edit::Clipboard;
use crate::model::project::{Project, Track};
use crate::model::session::{Command, Request};
use crate::shared::json::Json;
use crate::shared::keys::ctrl;
use crate::shared::tool_buttons::{ToolButton, tool_buttons};
use eframe::egui::{Key, Ui};
use openware_native::icons;

pub const COMMANDS: [Command; 4] = [
    Command::new("edit.cut-leave-gap", cut_leave_gap),
    Command::new("edit.delete-leave-gap", delete_leave_gap),
    Command::new("edit.silence", silence),
    Command::new("edit.trim", trim),
];

/// Changes the selected time of each selected track with `edit`, as the step of the history called
/// `name`; with only the cursor, nothing changes. A label the selection snaps to stays while
/// Preferences says so.
fn change(
    project: &mut Project,
    name: &str,
    edit: fn(&mut Track, f64, f64),
) -> Result<Json, String> {
    let (start, end) = (project.selection.start, project.selection.end);
    if end <= start {
        return Ok(Json::Null);
    }
    let retained = project.snapped_labels((start, end));
    let selected = project.tracks.iter_mut().filter(|track| track.selected);
    selected.for_each(|track| edit(track, start, end));
    project.retain_labels(retained, None);
    let span = format!("{:.2} seconds at t={start:.2}", end - start);
    project.push_step(name, format!("{name}: {span}"));
    Ok(Json::Null)
}

/// Moves the selected audio to the clipboard and leaves empty time where it was.
fn cut_leave_gap(project: &mut Project, _: &Json) -> Result<Json, String> {
    let (start, end) = (project.selection.start, project.selection.end);
    let selected = project.tracks.iter().filter(|track| track.selected);
    let tracks: Vec<Track> = selected.map(|track| track.copy(start, end)).collect();
    if end > start && !tracks.is_empty() {
        project.clipboard = Some(Clipboard { start, end, tracks });
    }
    change(project, "Cut and leave gap", Track::lift)
}

fn delete_leave_gap(project: &mut Project, _: &Json) -> Result<Json, String> {
    change(project, "Delete and leave gap", Track::lift)
}

/// Replaces the selected audio with digital silence of the same length.
fn silence(project: &mut Project, _: &Json) -> Result<Json, String> {
    change(project, "Silence", |track, start, end| {
        track.change_samples(start, end, |samples, _, _| samples.fill(0.0));
    })
}

/// Removes the audio outside the selected time; what is kept stays at its time.
fn trim(project: &mut Project, _: &Json) -> Result<Json, String> {
    change(project, "Trim Audio", |track, start, end| {
        track.lift(f64::NEG_INFINITY, start);
        track.lift(end, f64::INFINITY);
    })
}

/// The Edit toolbar's Trim audio outside selection and Silence audio selection buttons.
const BUTTONS: [ToolButton; 2] = [
    (
        icons::CROP,
        "Trim audio outside selection",
        ctrl(Key::T),
        "edit.trim",
    ),
    (
        icons::VOLUME_X,
        "Silence audio selection",
        ctrl(Key::L),
        "edit.silence",
    ),
];

/// The Edit toolbar's Trim audio outside selection and Silence audio selection buttons, each with
/// its name and shortcut as its tooltip; the command of the one pressed.
pub fn edit_buttons(ui: &mut Ui) -> Option<Request> {
    tool_buttons(ui, &BUTTONS)
}
