//! Cutting, copying, pasting, deleting and duplicating audio (audio.edit).
//! Sync-lock (audio.sync-lock): length edits hit the whole track group.

#[cfg(test)]
mod tests;

use crate::model::edit::Clipboard;
use crate::model::project::{Project, Track};
use crate::model::session::Command;
use crate::shared::json::{Json, switched};
use std::iter;

pub const COMMANDS: [Command; 7] = [
    Command::new("edit.cut", cut),
    Command::new("edit.copy", copy),
    Command::new("edit.paste", paste),
    Command::new("edit.delete", delete),
    Command::new("edit.duplicate", duplicate),
    Command::new("tracks.sync-lock", switch),
    Command::new("select.sync-locked", select_locked),
];

/// The selected time, unless it is only the cursor.
fn selected_time(project: &Project) -> Option<(f64, f64)> {
    let (start, end) = (project.selection.start, project.selection.end);
    (end > start).then_some((start, end))
}

/// The selected audio of each selected track, at its time.
fn selected_audio(project: &Project, (start, end): (f64, f64)) -> Vec<Track> {
    let selected = project.tracks.iter().filter(|track| track.selected);
    selected.map(|track| track.copy(start, end)).collect()
}

/// Moves the selected audio to the clipboard and closes up behind it, leaving a cut line that
/// holds it on each selected audio track while Enable cut lines is checked.
fn cut(project: &mut Project, args: &Json) -> Result<Json, String> {
    copy(project, args)?;
    if project.leaves_cut_lines() {
        leave_cut_lines(project);
    }
    remove(project, "Cut", |_| "Cut to the clipboard".to_string())
}

/// Leaves a cut line holding the selected audio on each selected audio track, where the cut
/// that follows closes up.
fn leave_cut_lines(project: &mut Project) {
    let Some((start, end)) = selected_time(project) else {
        return;
    };
    let audio = |track: &&mut Track| track.selected && track.labels.is_none();
    for track in project.tracks.iter_mut().filter(audio) {
        let piece = track.copy(start, end);
        track.leave_cut_line(piece, (start, end));
    }
}

/// Copies the selected audio to the clipboard; with no time or track selected, nothing changes.
fn copy(project: &mut Project, _: &Json) -> Result<Json, String> {
    let Some((start, end)) = selected_time(project) else {
        return Ok(Json::Null);
    };
    let tracks = selected_audio(project, (start, end));
    if !tracks.is_empty() {
        project.clipboard = Some(Clipboard { start, end, tracks });
    }
    Ok(Json::Null)
}

fn delete(project: &mut Project, _: &Json) -> Result<Json, String> {
    remove(project, "Delete", |(start, end)| {
        format!("Deleted {:.2} seconds at t={start:.2}", end - start)
    })
}

/// Removes the selected audio, closing up behind it on each selected track, and leaves the cursor
/// where it started: the step of the history called `name`, listed as `describe` gives from the
/// time removed. A label the selection snaps to stays as a point while Preferences says so, and
/// the clips after the selection move up to its start while Preferences says editing moves them.
fn remove(
    project: &mut Project,
    name: &str,
    describe: fn((f64, f64)) -> String,
) -> Result<Json, String> {
    let Some((start, end)) = selected_time(project) else {
        return Ok(Json::Null);
    };
    let retained = project.snapped_labels((start, end));
    let removal = match project.moves_other_clips() {
        true => Track::remove_closing_up,
        false => Track::remove,
    };
    let selected = project.tracks.iter_mut().filter(|track| track.selected);
    selected.for_each(|track| removal(track, start, end));
    project.retain_labels(retained, Some(start));
    follow(project, (end, start));
    project.selection.end = start;
    project.push_step(name, describe((start, end)));
    Ok(Json::Null)
}

/// Inserts the clipboard's tracks, in order, into the selected tracks at the selection's start,
/// replacing the selected time, then selects what was pasted. While Preferences says to paste
/// audio as new clips, what is pasted stays clips of its own.
fn paste(project: &mut Project, _: &Json) -> Result<Json, String> {
    let selected = project.tracks.iter().any(|track| track.selected);
    let Some(clipboard) = project.clipboard.clone().filter(|_| selected) else {
        return Ok(Json::Null);
    };
    let (start, end) = (project.selection.start, project.selection.end);
    let span = (clipboard.start, clipboard.end);
    let insertion = match project.pastes_new_clips() {
        true => Track::insert_clips,
        false => Track::insert,
    };
    let selected = project.tracks.iter_mut().filter(|track| track.selected);
    for (track, piece) in selected.zip(&clipboard.tracks) {
        track.clear(start, end);
        insertion(track, start, piece, span);
    }
    project.selection.end = start + clipboard.end - clipboard.start;
    follow(project, (end, project.selection.end));
    project.push_step("Paste", "Pasted from the clipboard".to_string());
    Ok(Json::Null)
}

/// Copies the selected audio of each selected track to a new track of the same name at the end,
/// at the same time.
fn duplicate(project: &mut Project, _: &Json) -> Result<Json, String> {
    let copies = selected_time(project).map(|time| selected_audio(project, time));
    let copies = copies.unwrap_or_default();
    if !copies.is_empty() {
        copies
            .into_iter()
            .for_each(|track| project.add_track(track));
        project.push_step("Duplicate", "Duplicated".to_string());
    }
    Ok(Json::Null)
}

/// Sets or flips sync-lock.
fn switch(project: &mut Project, args: &Json) -> Result<Json, String> {
    project.sync_lock = switched(args, project.sync_lock);
    Ok(Json::Null)
}

/// Selects all tracks in selected tracks' groups.
fn select_locked(project: &mut Project, _: &Json) -> Result<Json, String> {
    let (chosen, groups) = (chosen_groups(project), groups(&project.tracks));
    let tracks = project.tracks.iter_mut().zip(groups);
    tracks.for_each(|(track, group)| track.selected |= chosen.contains(&group));
    Ok(Json::Null)
}

/// Group per track; audio below a label track starts a new one.
fn groups(tracks: &[Track]) -> Vec<usize> {
    let starts = |pair: &[Track]| pair[0].labels.is_some() && pair[1].labels.is_none();
    let below = tracks.windows(2).scan(0, |group, pair| {
        *group += usize::from(starts(pair));
        Some(*group)
    });
    iter::once(0).chain(below).take(tracks.len()).collect()
}

fn chosen_groups(project: &Project) -> Vec<usize> {
    let tracks = project.tracks.iter().zip(groups(&project.tracks));
    tracks
        .filter_map(|(track, group)| track.selected.then_some(group))
        .collect()
}

/// Per track: selected, or in a selected group with sync-lock on.
fn edited(project: &Project) -> Vec<bool> {
    let chosen = chosen_groups(project);
    let locked = |group: usize| project.sync_lock && chosen.contains(&group);
    let tracks = project.tracks.iter().zip(groups(&project.tracks));
    tracks
        .map(|(track, group)| track.selected || locked(group))
        .collect()
}

/// Shows the sync-lock mark: edited though unselected.
pub fn marked(project: &Project, index: usize) -> bool {
    edited(project)[index] && !project.tracks[index].selected
}

/// Mirrors an `old`->`new` edit in locked unselected tracks.
fn follow(project: &mut Project, (old, new): (f64, f64)) {
    let edited = edited(project);
    let tracks = project.tracks.iter_mut().zip(edited);
    let locked = tracks.filter(|(track, edited)| *edited && !track.selected);
    for (track, _) in locked {
        if new < old {
            track.remove(new, old);
        } else {
            let silence = Track::empty("", track.rate, track.channels);
            track.insert(old, &silence, (old, new));
        }
    }
}
