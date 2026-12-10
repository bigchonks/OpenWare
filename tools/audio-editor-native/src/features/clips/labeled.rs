//! Labeled Audio (audio.labeled-audio).

use super::{detach_silences, join_touched};
use crate::model::{edit::Clipboard, project::Project, project::Track, session::Command};
use crate::shared::json::Json;

pub const LABELED_COMMANDS: [Command; 9] = [
    Command::new("edit.labeled-cut", cut),
    Command::new("edit.labeled-delete", delete),
    Command::new("edit.labeled-cut-leave-gap", cut_leave_gap),
    Command::new("edit.labeled-delete-leave-gap", delete_leave_gap),
    Command::new("edit.labeled-silence", silence),
    Command::new("edit.labeled-copy", copy),
    Command::new("edit.labeled-split", split),
    Command::new("edit.labeled-join", join),
    Command::new("edit.labeled-detach-at-silences", detach_at_silences),
];

fn labels_in_selection(project: &Project) -> Vec<(f64, f64)> {
    let (start, end) = (project.selection.start, project.selection.end);
    let selected = project.tracks.iter().filter(|track| track.selected);
    let labels = selected.filter_map(|x| x.labels.as_deref()).flatten();
    let inside = labels.filter(|label| start <= label.start && label.end <= end);
    inside.map(|label| (label.start, label.end)).collect()
}

/// Earliest first, touching ones merged.
pub(super) fn regions(project: &Project) -> Vec<(f64, f64)> {
    let mut spans = labels_in_selection(project);
    spans.retain(|(start, end)| end > start);
    spans.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut merged: Vec<(f64, f64)> = Vec::new();
    for (start, end) in spans {
        match merged.last_mut() {
            Some(last) if start <= last.1 => last.1 = last.1.max(end),
            _ => merged.push((start, end)),
        }
    }
    merged
}

fn edited(track: &Track) -> bool {
    track.selected && track.labels.is_none()
}

/// Latest first, so earlier spans stay put.
fn change(
    project: &mut Project,
    (name, description): (&str, &str),
    edit: fn(&mut Track, f64, f64),
) -> Result<Json, String> {
    let regions = regions(project);
    if regions.is_empty() {
        return Ok(Json::Null);
    }
    for track in project.tracks.iter_mut().filter(|track| edited(track)) {
        let latest_first = regions.iter().rev();
        latest_first.for_each(|&(start, end)| edit(track, start, end));
    }
    project.push_step(name, description.into());
    Ok(Json::Null)
}

/// Copies regions, gaps between.
fn copy(project: &mut Project, _: &Json) -> Result<Json, String> {
    let regions = regions(project);
    let (Some(&(start, _)), Some(&(_, end))) = (regions.first(), regions.last()) else {
        return Ok(Json::Null);
    };
    let piece = |track: &Track| {
        let mut piece = track.copy(start, end);
        let copies = regions.iter().map(|&(from, to)| track.copy(from, to));
        piece.clips = copies.flat_map(|copy| copy.clips).collect();
        piece
    };
    let audio_tracks = project.tracks.iter().filter(|track| edited(track));
    let tracks: Vec<_> = audio_tracks.map(piece).collect();
    if !tracks.is_empty() {
        project.clipboard = Some(Clipboard { start, end, tracks });
    }
    Ok(Json::Null)
}

fn cut(project: &mut Project, args: &Json) -> Result<Json, String> {
    copy(project, args)?;
    let step = (
        "Cut Labeled Audio",
        "Cut labeled audio regions to clipboard",
    );
    change(project, step, Track::remove)
}

fn delete(project: &mut Project, _: &Json) -> Result<Json, String> {
    let step = ("Delete Labeled Audio", "Deleted labeled audio regions");
    change(project, step, Track::remove)
}

fn cut_leave_gap(project: &mut Project, args: &Json) -> Result<Json, String> {
    copy(project, args)?;
    let step = (
        "Split Cut Labeled Audio",
        "Split Cut labeled audio regions to clipboard",
    );
    change(project, step, Track::lift)
}

fn delete_leave_gap(project: &mut Project, _: &Json) -> Result<Json, String> {
    let step = (
        "Split Delete Labeled Audio",
        "Split Deleted labeled audio regions",
    );
    change(project, step, Track::lift)
}

fn silence(project: &mut Project, _: &Json) -> Result<Json, String> {
    let step = ("Silence Labeled Audio", "Silenced labeled audio regions");
    change(project, step, |track, start, end| {
        track.change_samples(start, end, |samples, _, _| samples.fill(0.0));
    })
}

/// Splits at each label's ends.
fn split(project: &mut Project, _: &Json) -> Result<Json, String> {
    let labels = labels_in_selection(project);
    if labels.is_empty() {
        return Ok(Json::Null);
    }
    let times: Vec<f64> = labels.into_iter().flat_map(|(a, b)| [a, b]).collect();
    for track in project.tracks.iter_mut().filter(|track| edited(track)) {
        times.iter().for_each(|&time| track.split_at(time));
    }
    let description = "Split labeled audio (points or regions)".into();
    project.push_step("Split Labeled Audio", description);
    Ok(Json::Null)
}

/// clip.join per region.
fn join(project: &mut Project, _: &Json) -> Result<Json, String> {
    let step = (
        "Join Labeled Audio",
        "Joined labeled audio (points or regions)",
    );
    change(project, step, |track, start, end| {
        join_touched(track, (start, end));
    })
}

/// clip.detach-at-silences per region.
fn detach_at_silences(project: &mut Project, _: &Json) -> Result<Json, String> {
    let step = ("Detach Labeled Audio", "Detached labeled audio regions");
    change(project, step, |track, start, end| {
        detach_silences(track, (start, end));
    })
}
