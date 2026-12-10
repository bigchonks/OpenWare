//! Selecting time and tracks with the mouse, the keyboard and the Selection toolbar
//! (audio.selection).

mod pointer;
mod select_commands;
#[cfg(test)]
mod select_commands_tests;
#[cfg(test)]
mod tests;
mod toolbar;
mod zero_crossings;

use crate::model::project::Project;
use crate::model::session::Command;
use crate::shared::json::Json;
use crate::shared::time::parse_time;

pub use pointer::{SNAP_COMMANDS, TOOL_COMMANDS, snapping_toolbar, tools_toolbar};
pub use pointer::{name_button, track_pointer};
pub use select_commands::SELECT_COMMANDS;
pub use toolbar::toolbar;

pub const COMMANDS: [Command; 6] = [
    Command::new("select.time", select_time),
    Command::new("select.extend", select_extend),
    Command::new("track.select", track_select),
    Command::new("select.all", select_all),
    Command::new("select.none", select_none),
    Command::new("view.selection-mode", selection_mode),
];

/// The Selection toolbar's modes: the id view.selection-mode takes, the option's name, and the
/// two fields it shows.
const MODES: [(&str, &str, [Field; 2]); 4] = [
    ("start-end", "Start and End", [Field::Start, Field::End]),
    (
        "start-length",
        "Start and Length",
        [Field::Start, Field::Length],
    ),
    ("length-end", "Length and End", [Field::Length, Field::End]),
    (
        "length-center",
        "Length and Center",
        [Field::Length, Field::Center],
    ),
];

/// What a field of the Selection toolbar shows of the selection.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Field {
    Start,
    End,
    Length,
    Center,
}

/// Selects from `start` to `end`, each a number of seconds or a typed time, on the tracks at the
/// `tracks` indices. An edge left out stays, and one given alone that passes the other takes it
/// along; without `tracks` the selected tracks stay.
fn select_time(project: &mut Project, args: &Json) -> Result<Json, String> {
    let tracks = args.get("tracks").filter(|tracks| **tracks != Json::Null);
    let tracks: Option<Vec<usize>> = tracks
        .map(|tracks| {
            tracks
                .as_array()
                .iter()
                .map(|at| index(project, at))
                .collect()
        })
        .transpose()?;
    let (given_start, given_end) = (edge(args, "start")?, edge(args, "end")?);
    let selection = &mut project.selection;
    let mut start = given_start.unwrap_or(selection.start);
    let mut end = given_end.unwrap_or(selection.end);
    if start > end {
        match (given_start, given_end) {
            (Some(_), None) => end = start,
            (None, Some(_)) => start = end,
            _ => (start, end) = (end, start),
        }
    }
    (selection.start, selection.end) = (start, end);
    if let Some(tracks) = tracks {
        selection.anchor = tracks.first().copied();
        for (at, track) in project.tracks.iter_mut().enumerate() {
            track.selected = tracks.contains(&at);
        }
    }
    Ok(Json::Null)
}

/// Moves the selection's edge nearer to `to` there, as Shift and a click on a track does.
fn select_extend(project: &mut Project, args: &Json) -> Result<Json, String> {
    let to = edge(args, "to")?.ok_or("Extending the selection needs a time.")?;
    let selection = &mut project.selection;
    let inside = to <= selection.end && to - selection.start < selection.end - to;
    if to < selection.start || inside {
        selection.start = to;
    } else {
        selection.end = to;
    }
    Ok(Json::Null)
}

/// Selects the track at `track` alone, adds or removes it in `toggle` mode, or in `range` mode
/// selects every track from the one whose name was clicked last.
fn track_select(project: &mut Project, args: &Json) -> Result<Json, String> {
    let at = index(project, args.get("track").unwrap_or(&Json::Null))?;
    let mode = args.get("mode").and_then(Json::as_str).unwrap_or("single");
    if !["single", "toggle", "range"].contains(&mode) {
        return Err(format!("{mode} is not a way to select a track."));
    }
    let anchor = project
        .selection
        .anchor
        .filter(|anchor| *anchor < project.tracks.len());
    let anchor = anchor.unwrap_or(at);
    let range = anchor.min(at)..=anchor.max(at);
    for (other, track) in project.tracks.iter_mut().enumerate() {
        track.selected = match mode {
            "single" => other == at,
            "toggle" => track.selected != (other == at),
            _ => range.contains(&other),
        };
    }
    if mode != "range" {
        project.selection.anchor = Some(at);
    }
    Ok(Json::Null)
}

/// Selects every track from the project's start to its end.
fn select_all(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.select_all();
    Ok(Json::Null)
}

/// Selects no track, keeping the selected time.
fn select_none(project: &mut Project, _: &Json) -> Result<Json, String> {
    project
        .tracks
        .iter_mut()
        .for_each(|track| track.selected = false);
    Ok(Json::Null)
}

/// Sets the Selection toolbar's mode, which renames its fields after what they show.
fn selection_mode(project: &mut Project, args: &Json) -> Result<Json, String> {
    let mode = args.get("mode").and_then(Json::as_str).unwrap_or_default();
    let known = MODES.iter().find(|(id, ..)| *id == mode);
    project.selection_mode = known.ok_or(format!("{mode} is not a selection mode."))?.0;
    Ok(Json::Null)
}

/// The index of an existing track.
fn index(project: &Project, value: &Json) -> Result<usize, String> {
    let index = value
        .as_index()
        .filter(|index| *index < project.tracks.len());
    index.ok_or_else(|| "There is no such track.".to_string())
}

/// The time an argument gives, as a number of seconds or as typed into a field; None when it is
/// left out. A time before the project's start is its start.
fn edge(args: &Json, name: &str) -> Result<Option<f64>, String> {
    let time = match args.get(name) {
        None | Some(Json::Null) => return Ok(None),
        Some(Json::String(text)) => parse_time(text).ok_or(format!("{text} is not a time.")),
        Some(value) => value.as_f64().ok_or(format!("The {name} is not a time.")),
    };
    time.map(|time| Some(time.max(0.0)))
}
