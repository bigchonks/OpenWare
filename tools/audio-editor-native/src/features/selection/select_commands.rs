//! The Select menu's commands by track, region and clip, the stored cursor and zero crossings
//! (audio.select-commands), which build on the selection of audio.selection.

use super::zero_crossings::zero_crossing_near;
use crate::model::project::Project;
use crate::model::session::Command;
use crate::shared::clip_spans::{SAME_TIME, boundary_after, boundary_before};
use crate::shared::clip_spans::{clip_boundaries, clip_spans};
use crate::shared::json::Json;

pub const SELECT_COMMANDS: [Command; 15] = [
    Command::new("select.all-tracks", all_tracks),
    Command::new("select.left-at-playback", left_at_playback),
    Command::new("select.right-at-playback", right_at_playback),
    Command::new("select.track-start-to-cursor", track_start_to_cursor),
    Command::new("select.cursor-to-track-end", cursor_to_track_end),
    Command::new("select.track-start-to-end", track_start_to_end),
    Command::new("select.store", store),
    Command::new("select.retrieve", retrieve),
    Command::new(
        "select.previous-boundary-to-cursor",
        previous_boundary_to_cursor,
    ),
    Command::new("select.cursor-to-next-boundary", cursor_to_next_boundary),
    Command::new("select.previous-clip", previous_clip),
    Command::new("select.next-clip", next_clip),
    Command::new("select.store-cursor", store_cursor),
    Command::new("cursor.to-stored", to_stored_cursor),
    Command::new("select.zero-crossings", zero_crossings),
];

/// A clip's start and end on the timeline, in seconds.
type Span = (f64, f64);

/// How far At Zero Crossings looks on each side of an edge, in seconds.
const ZERO_CROSSING_REACH: f64 = 0.005;

/// Selects from `start` to `end`, the earlier first, when both are known; otherwise nothing
/// changes.
fn select(project: &mut Project, start: Option<f64>, end: Option<f64>) -> Result<Json, String> {
    if let (Some(start), Some(end)) = (start, end) {
        let selection = &mut project.selection;
        (selection.start, selection.end) = (start.min(end), start.max(end));
    }
    Ok(Json::Null)
}

/// Extends the selected time to every track.
fn all_tracks(project: &mut Project, _: &Json) -> Result<Json, String> {
    let tracks = project.tracks.iter_mut();
    tracks.for_each(|track| track.selected = true);
    Ok(Json::Null)
}

/// Where the play head is while playing or paused.
fn play_head(project: &Project) -> Option<f64> {
    let transport = &project.transport;
    transport.playing().then_some(transport.position)
}

/// Moves the selection's start to the play head; while stopped nothing changes.
fn left_at_playback(project: &mut Project, _: &Json) -> Result<Json, String> {
    let end = Some(project.selection.end);
    select(project, play_head(project), end)
}

/// Moves the selection's end to the play head; while stopped nothing changes.
fn right_at_playback(project: &mut Project, _: &Json) -> Result<Json, String> {
    let start = Some(project.selection.start);
    select(project, start, play_head(project))
}

/// Selects from the start of the selected tracks' audio to the selection's end.
fn track_start_to_cursor(project: &mut Project, _: &Json) -> Result<Json, String> {
    let end = Some(project.selection.end);
    select(project, clip_boundaries(project).first().copied(), end)
}

/// Selects from the selection's start to the end of the selected tracks' audio.
fn cursor_to_track_end(project: &mut Project, _: &Json) -> Result<Json, String> {
    let start = Some(project.selection.start);
    select(project, start, clip_boundaries(project).last().copied())
}

/// Selects the selected tracks' audio from its start to its end.
fn track_start_to_end(project: &mut Project, _: &Json) -> Result<Json, String> {
    let times = clip_boundaries(project);
    select(project, times.first().copied(), times.last().copied())
}

/// Keeps the selected time for Retrieve Selection.
fn store(project: &mut Project, _: &Json) -> Result<Json, String> {
    let selection = &mut project.selection;
    selection.stored = Some((selection.start, selection.end));
    Ok(Json::Null)
}

/// Selects the time Store Selection kept; before then nothing changes.
fn retrieve(project: &mut Project, _: &Json) -> Result<Json, String> {
    let stored = project.selection.stored;
    select(
        project,
        stored.map(|span| span.0),
        stored.map(|span| span.1),
    )
}

/// Selects from the clip start or end before the selection's start to the selection's end.
fn previous_boundary_to_cursor(project: &mut Project, _: &Json) -> Result<Json, String> {
    let (start, end) = (project.selection.start, project.selection.end);
    select(project, boundary_before(project, start), Some(end))
}

/// Selects from the selection's start to the clip start or end after the selection's end.
fn cursor_to_next_boundary(project: &mut Project, _: &Json) -> Result<Json, String> {
    let (start, end) = (project.selection.start, project.selection.end);
    select(project, Some(start), boundary_after(project, end))
}

/// Selects the time of the clip `pick` chooses among those of the selected tracks, earliest
/// first, given the selection's start.
fn select_clip(
    project: &mut Project,
    pick: fn(Vec<Span>, f64) -> Option<Span>,
) -> Result<Json, String> {
    let clip = pick(clip_spans(project), project.selection.start);
    select(project, clip.map(|span| span.0), clip.map(|span| span.1))
}

/// Selects the time of the last clip that starts before the selection.
fn previous_clip(project: &mut Project, _: &Json) -> Result<Json, String> {
    select_clip(project, |spans, from| {
        let mut earlier = spans.into_iter().rev();
        earlier.find(|(start, _)| *start < from - SAME_TIME)
    })
}

/// Selects the time of the first clip that starts after the selection's start.
fn next_clip(project: &mut Project, _: &Json) -> Result<Json, String> {
    select_clip(project, |spans, from| {
        let mut later = spans.into_iter();
        later.find(|(start, _)| *start > from + SAME_TIME)
    })
}

/// Keeps the play head's place while playing, else the cursor's, for Cursor to Stored Cursor
/// Position.
fn store_cursor(project: &mut Project, _: &Json) -> Result<Json, String> {
    let at = project.transport.position(project.selection.start);
    project.selection.stored_cursor = Some(at);
    Ok(Json::Null)
}

/// Puts the cursor where Store Cursor Position kept it; before then nothing changes.
fn to_stored_cursor(project: &mut Project, _: &Json) -> Result<Json, String> {
    let at = project.selection.stored_cursor;
    select(project, at, at)
}

/// Moves the selection's edges to the nearest zero crossings of the first selected track, so
/// that its first and last samples are the quietest beside a crossing; a cursor stays a cursor.
fn zero_crossings(project: &mut Project, _: &Json) -> Result<Json, String> {
    let Some(track) = project.tracks.iter().find(|track| track.selected) else {
        return Ok(Json::Null);
    };
    let rate = track.rate();
    let reach = (rate * ZERO_CROSSING_REACH).round() as usize;
    let near = |time: f64| zero_crossing_near(track, (time * rate).round() as usize, reach);
    let selection = project.selection;
    let first = near(selection.start);
    let after = match selection.end > selection.start {
        true => near(selection.end - 1.0 / rate) + 1,
        false => first,
    };
    select(
        project,
        Some(first as f64 / rate),
        Some(after as f64 / rate),
    )
}
