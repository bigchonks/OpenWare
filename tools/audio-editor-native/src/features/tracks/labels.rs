//! Labels on label tracks (audio.labels): adding a label track, adding labels at the selection or
//! the play head, changing their text and times, and selecting the time of the next or previous
//! label.

use crate::model::label::{LABEL_TRACK_NAME, Label, place};
use crate::model::project::{Project, Track};
use crate::model::session::Command;
use crate::shared::json::Json;

pub const LABEL_COMMANDS: [Command; 8] = [
    Command::new("file.import-labels", super::label_files::import_labels),
    Command::new("label.add", add),
    Command::new("label.add-at-playback", add_at_playback),
    Command::new("label.set", set),
    Command::new("tracks.add-label", add_label_track),
    Command::new("select.next-label", next_label),
    Command::new("select.previous-label", previous_label),
    Command::new("edit.label-editor", edit_labels),
];

fn add(project: &mut Project, args: &Json) -> Result<Json, String> {
    let span = (project.selection.start, project.selection.end);
    add_label(project, args, span)
}

/// Adds a point label at the play head while playing; while stopped, nothing changes.
fn add_at_playback(project: &mut Project, args: &Json) -> Result<Json, String> {
    if !project.transport.playing() {
        return Ok(Json::Null);
    }
    let at = project.transport.position;
    add_label(project, args, (at, at))
}

/// Adds a label spanning `span` with the text `args` gives, as Project::add_label does.
fn add_label(project: &mut Project, args: &Json, span: (f64, f64)) -> Result<Json, String> {
    let text = args.get("text").and_then(Json::as_str).unwrap_or_default();
    project.add_label(text, span);
    Ok(Json::Null)
}

/// Changes the text or times of the label `args` names by its track and index, keeping the
/// labels in time order; a start after the end swaps them.
fn set(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = |key| args.get(key).and_then(Json::as_index);
    let track = index("track").and_then(|track| project.tracks.get_mut(track));
    let labels = track.and_then(|track| track.labels.as_mut());
    let labels = labels.ok_or("There is no such label track.")?;
    let at = index("label").filter(|at| *at < labels.len());
    let label = labels.remove(at.ok_or("The label track has no such label.")?);
    let time = |key, old: f64| args.get(key).and_then(Json::as_f64).unwrap_or(old).max(0.0);
    let (start, end) = (time("start", label.start), time("end", label.end));
    let text = args.get("text").and_then(Json::as_str);
    let text = text.unwrap_or(&label.text);
    let changed = Label::new(text, (start.min(end), start.max(end)));
    let description = format!("Modified label '{text}'");
    let edited = changed != label;
    place(labels, changed);
    if edited {
        project.push_step("Label Edit", description);
    }
    Ok(Json::Null)
}

/// Adds an empty label track at the end, named Labels and the first number no track has, and
/// selects it alone.
fn add_label_track(project: &mut Project, _: &Json) -> Result<Json, String> {
    let name = project.numbered_name(LABEL_TRACK_NAME);
    project.add_alone(Track::label_track(&name, project.rate));
    let description = "Created new label track".to_string();
    project.push_step("New Track", description);
    Ok(Json::Null)
}

/// Selects the time of the first label starting after the selection's start, or of the first
/// label when none does.
fn next_label(project: &mut Project, _: &Json) -> Result<Json, String> {
    select_label(project, |labels, at| {
        labels
            .iter()
            .position(|label| label.start > at)
            .unwrap_or(0)
    })
}

/// Selects the time of the last label starting before the selection's start, or of the last
/// label when none does.
fn previous_label(project: &mut Project, _: &Json) -> Result<Json, String> {
    select_label(project, |labels, at| {
        let before = labels.iter().rposition(|label| label.start < at);
        before.unwrap_or(labels.len() - 1)
    })
}

/// Selects the time of the label `find` gives the index of, from the labels of the first label
/// track at or below the focused track, else of the first label track, and the selection's start.
/// Without labels, nothing changes.
fn select_label(project: &mut Project, find: fn(&[Label], f64) -> usize) -> Result<Json, String> {
    let below = project.tracks.iter().skip(project.focused().unwrap_or(0));
    let labels = |track: &Track| track.labels.clone().filter(|labels| !labels.is_empty());
    let found = below.filter_map(labels).next();
    let Some(labels) = found.or_else(|| project.tracks.iter().find_map(labels)) else {
        return Ok(Json::Null);
    };
    let label = &labels[find(&labels, project.selection.start)];
    (project.selection.start, project.selection.end) = (label.start, label.end);
    Ok(Json::Null)
}

/// Sets all label tracks' labels to the {track, text, start, end} rows of `args` in one step.
fn edit_labels(project: &mut Project, args: &Json) -> Result<Json, String> {
    let (kept, mut changed) = (kept_labels(project, args)?, false);
    for (track, kept) in project.tracks.iter_mut().zip(kept) {
        if kept.is_some() && track.labels != kept {
            (track.labels, changed) = (kept, true);
        }
    }
    if changed {
        project.push_step("Label", "Edited labels".to_string());
    }
    Ok(Json::Null)
}

/// Each track's labels from the rows of `args`; None for non-label tracks.
fn kept_labels(project: &Project, args: &Json) -> Result<Vec<Option<Vec<Label>>>, String> {
    let tracks = project.tracks.iter();
    let mut kept: Vec<_> = tracks
        .map(|track| track.labels.as_ref().map(|_| vec![]))
        .collect();
    for row in args.get("labels").map_or(&[][..], Json::as_array) {
        let track = row.get("track").and_then(Json::as_index);
        let labels = track.and_then(|track| kept.get_mut(track)?.as_mut());
        let labels = labels.ok_or("A row of the Label Editor is not on a label track.")?;
        let label = Label::read(row).ok_or("A row needs its text, start and end.")?;
        let (start, end) = (label.start.max(0.0), label.end.max(0.0));
        place(
            labels,
            Label::new(&label.text, (start.min(end), start.max(end))),
        );
    }
    Ok(kept)
}
