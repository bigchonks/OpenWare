//! Moving the cursor from the keyboard and the Transport menu (audio.cursor).

#[cfg(test)]
mod tests;

use crate::model::project::Project;
use crate::model::session::Command;
use crate::shared::clip_spans::{boundary_after, boundary_before, clip_boundaries};
use crate::shared::json::Json;

pub const COMMANDS: [Command; 12] = [
    Command::new("cursor.selection-start", selection_start),
    Command::new("cursor.selection-end", selection_end),
    Command::new("cursor.track-start", track_start),
    Command::new("cursor.track-end", track_end),
    Command::new("cursor.previous-clip-boundary", previous_boundary),
    Command::new("cursor.next-clip-boundary", next_boundary),
    Command::new("cursor.left", left),
    Command::new("cursor.right", right),
    Command::new("cursor.seek-back", seek_back),
    Command::new("cursor.seek-forward", seek_forward),
    Command::new("cursor.long-seek-back", long_seek_back),
    Command::new("cursor.long-seek-forward", long_seek_forward),
];

/// Puts the cursor at `at`.
fn put(project: &mut Project, at: f64) -> Result<Json, String> {
    (project.selection.start, project.selection.end) = (at, at);
    Ok(Json::Null)
}

fn selection_start(project: &mut Project, _: &Json) -> Result<Json, String> {
    put(project, project.selection.start)
}

fn selection_end(project: &mut Project, _: &Json) -> Result<Json, String> {
    put(project, project.selection.end)
}

/// Moves the cursor to the start of the selected tracks' audio.
fn track_start(project: &mut Project, _: &Json) -> Result<Json, String> {
    let start = clip_boundaries(project).first().copied().unwrap_or(0.0);
    put(project, start)
}

/// Moves the cursor to the end of the selected tracks' audio.
fn track_end(project: &mut Project, _: &Json) -> Result<Json, String> {
    let end = clip_boundaries(project).last().copied().unwrap_or(0.0);
    put(project, end)
}

/// Moves the cursor to the nearest clip start or end before the selection's start; without one,
/// nothing moves.
fn previous_boundary(project: &mut Project, _: &Json) -> Result<Json, String> {
    match boundary_before(project, project.selection.start) {
        Some(time) => put(project, time),
        None => Ok(Json::Null),
    }
}

/// Moves the cursor to the nearest clip start or end after the selection's end; without one,
/// nothing moves.
fn next_boundary(project: &mut Project, _: &Json) -> Result<Json, String> {
    match boundary_after(project, project.selection.end) {
        Some(time) => put(project, time),
        None => Ok(Json::Null),
    }
}

/// Moves the cursor by `by` seconds from the selection's start when going left, or from its end
/// when going right, keeping it between the project's start and end.
fn step(project: &mut Project, by: f64) -> Result<Json, String> {
    let selection = project.selection;
    let from = if by < 0.0 {
        selection.start
    } else {
        selection.end
    };
    put(project, (from + by).clamp(0.0, project.end()))
}

/// The time one pixel of the track area spans at the current zoom.
fn pixel(project: &Project) -> f64 {
    let view = project.view;
    (view.end - view.start) / view.width
}

/// Moves the cursor left by one pixel's time, or to the selection's start.
fn left(project: &mut Project, _: &Json) -> Result<Json, String> {
    let selection = project.selection;
    if selection.start < selection.end {
        return put(project, selection.start);
    }
    step(project, -pixel(project))
}

/// Moves the cursor right by one pixel's time, or to the selection's end.
fn right(project: &mut Project, _: &Json) -> Result<Json, String> {
    let selection = project.selection;
    if selection.start < selection.end {
        return put(project, selection.end);
    }
    step(project, pixel(project))
}

/// Moves the cursor back by the Short seek period of Preferences.
fn seek_back(project: &mut Project, _: &Json) -> Result<Json, String> {
    step(project, -project.preferences.seek_period(false))
}

/// Moves the cursor on by the Short seek period of Preferences.
fn seek_forward(project: &mut Project, _: &Json) -> Result<Json, String> {
    step(project, project.preferences.seek_period(false))
}

/// Moves the cursor back by the Long seek period of Preferences.
fn long_seek_back(project: &mut Project, _: &Json) -> Result<Json, String> {
    step(project, -project.preferences.seek_period(true))
}

/// Moves the cursor on by the Long seek period of Preferences.
fn long_seek_forward(project: &mut Project, _: &Json) -> Result<Json, String> {
    step(project, project.preferences.seek_period(true))
}
