//! Moving clips in time and onto other tracks, and trimming or stretching them by their edges
//! (audio.clip-move).

use crate::model::clip::{Clip, Hidden};
use crate::model::project::{Project, Track};
use crate::model::session::Command;
use crate::shared::json::Json;
use crate::shared::{clip_spans::SAME_TIME, resample::resample, time_stretch::stretch};

pub const MOVE_COMMANDS: [Command; 3] = [
    Command::new("clip.move", move_clip),
    Command::new("clip.trim", trim),
    Command::new("clip.stretch", stretch_clip),
];

/// An edge of a clip, its start or its end, and the time it is moved to.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Edge {
    start: bool,
    to: f64,
}

/// The clip `args` names by its track and its index on the track.
pub(super) fn clip_at(project: &Project, args: &Json) -> Result<(usize, usize), String> {
    let named = project.named_clip(args)?;
    named.ok_or_else(|| "The command needs the clip's track and index.".to_string())
}

/// The clip `args` names, and its edge and the time it moves that edge to.
fn edge_at(project: &Project, args: &Json) -> Result<((usize, usize), Edge), String> {
    let clip = clip_at(project, args)?;
    let start = match args.get("edge").and_then(Json::as_str) {
        Some("start") => true,
        Some("end") => false,
        _ => return Err("The command needs the edge to move: start or end.".to_string()),
    };
    let to = args.get("to").and_then(Json::as_f64);
    let to = to.ok_or("The command needs the time to move the edge to.")?;
    Ok((clip, Edge { start, to }))
}

/// Moves the clip `args` names by `by` seconds, onto the track `onto` when it names one, as
/// dragging its title bar does; it stops against a clip in its way, so clips never overlap. With
/// `all`, every clip of its track moves by the same time instead, as Shift and a drag does.
fn move_clip(project: &mut Project, args: &Json) -> Result<Json, String> {
    let (track, at) = clip_at(project, args)?;
    let by = args.get("by").and_then(Json::as_f64);
    let by = by.ok_or("clip.move needs how far to move the clip.")?;
    let moved = match args.get("all") == Some(&Json::Bool(true)) {
        true => shift_track(&mut project.tracks[track], by),
        false => move_one(project, (track, at), by, args)?,
    };
    if moved {
        project.push_step("Move Clip", format!("Moved clips by {by:.2} seconds"));
    }
    Ok(Json::Null)
}

/// Moves the clip at `at` on `track` by `by` seconds, onto the track `args` drops it on; false
/// when no place there is free, and it stays.
fn move_one(
    project: &mut Project,
    (track, at): (usize, usize),
    by: f64,
    args: &Json,
) -> Result<bool, String> {
    let onto = destination(project, track, args)?;
    let clip = project.tracks[track].clips.remove(at);
    let rate = project.tracks[track].rate;
    match place(&mut project.tracks[onto], clip, by, rate) {
        Ok(()) => Ok(true),
        Err(clip) => {
            project.tracks[track].clips.insert(at, *clip);
            Ok(false)
        }
    }
}

/// The track `args` drops the clip on, its own track unless `onto` names another, which must
/// have as many channels.
fn destination(project: &Project, track: usize, args: &Json) -> Result<usize, String> {
    let onto = args.get("onto").and_then(Json::as_index).unwrap_or(track);
    let target = project.tracks.get(onto);
    let target = target.ok_or_else(|| format!("There is no track {onto}."))?;
    if target.channels != project.tracks[track].channels {
        return Err("A clip moves only onto a track with as many channels.".to_string());
    }
    Ok(onto)
}

/// Puts `clip`, from a track at `rate` Hz, on `track` `by` seconds later than it started, where
/// it overlaps no clip; gives it back when there is no such place.
fn place(track: &mut Track, mut clip: Clip, by: f64, rate: u32) -> Result<(), Box<Clip>> {
    if track.rate != rate {
        clip.channels = resample(&clip.channels, track.rate() / f64::from(rate));
        clip.hidden = Hidden::default();
    }
    let length = clip.frames() as f64 / track.rate();
    let Some(start) = free_start(track, (clip.start + by, length), by) else {
        return Err(Box::new(clip));
    };
    clip.start = start;
    let at = track.clips.partition_point(|other| other.start < start);
    track.clips.insert(at, clip);
    Ok(())
}

/// Where a clip `length` seconds long, wanted at `wanted` after moving `by` seconds, can start on
/// `track` without overlapping its clips: moved back the way it came until it stops against the
/// clips in its way, or when that would take it before 0 s, on past them. None without room.
fn free_start(track: &Track, (wanted, length): (f64, f64), by: f64) -> Option<f64> {
    let rate = track.rate();
    let spans = track.clips.iter().map(|clip| (clip.start, clip.end(rate)));
    let spans: Vec<(f64, f64)> = spans.collect();
    let wanted = (wanted.max(0.0), length);
    let back = by <= 0.0;
    let search = |later| searched(&spans, wanted, later);
    search(back).or_else(|| search(!back))
}

/// Where a clip `length` seconds long, wanted at `start`, can start without overlapping `spans`:
/// moved after the spans in its way while `later`, else before them, until it overlaps none.
fn searched(spans: &[(f64, f64)], (mut start, length): (f64, f64), later: bool) -> Option<f64> {
    for _ in 0..=spans.len() {
        let in_way = overlapped(spans, (start, start + length));
        if in_way.is_empty() {
            return Some(start);
        }
        start = against(&in_way, length, later)?;
    }
    None
}

/// The spans among `spans` that overlap `start` to `end`; spans that only touch it do not.
fn overlapped(spans: &[(f64, f64)], (start, end): (f64, f64)) -> Vec<(f64, f64)> {
    let overlaps = |(from, to): &&(f64, f64)| *from < end - SAME_TIME && start < *to - SAME_TIME;
    spans.iter().filter(overlaps).copied().collect()
}

/// Where a clip `length` seconds long starts against the spans in its way, `in_way`: right after
/// them while `later`, else right before them; None when that is before 0 s.
fn against(in_way: &[(f64, f64)], length: f64, later: bool) -> Option<f64> {
    let (starts, ends) = (
        in_way.iter().map(|span| span.0),
        in_way.iter().map(|span| span.1),
    );
    let start = match later {
        true => ends.fold(0.0, f64::max),
        false => starts.fold(f64::INFINITY, f64::min) - length,
    };
    (start >= -SAME_TIME).then_some(start.max(0.0))
}

/// Moves every clip of `track` by `by` seconds, no further left than its first clip reaching 0 s;
/// false when nothing moves.
pub(super) fn shift_track(track: &mut Track, by: f64) -> bool {
    let first = track.clips.first().map_or(0.0, |clip| clip.start);
    let by = by.max(-first);
    track.clips.iter_mut().for_each(|clip| clip.start += by);
    by != 0.0
}

/// The time free around the clip at `at` on `track`: from the end of the clip before it, or 0 s,
/// to the start of the clip after it, if there is one.
fn room(track: &Track, at: usize) -> (f64, f64) {
    let rate = track.rate();
    let before = at.checked_sub(1).and_then(|before| track.clips.get(before));
    let low = before.map_or(0.0, |clip| clip.end(rate));
    let high = track
        .clips
        .get(at + 1)
        .map_or(f64::INFINITY, |after| after.start);
    (low, high)
}

/// How many frames the clip at `at` on `track` lasts with `edge` moved: rounded, at least one, and
/// no more than the free time beside it holds.
fn frames_with(track: &Track, at: usize, edge: Edge) -> usize {
    let (rate, (low, high)) = (track.rate(), room(track, at));
    let clip = &track.clips[at];
    let (start, end) = (clip.start, clip.end(rate));
    let (seconds, most) = match edge.start {
        true => (end - edge.to, end - low),
        false => (edge.to - start, high - start),
    };
    let frames = (seconds * rate).round().min((most * rate + 1e-6).floor());
    frames.max(1.0) as usize
}

/// Moves the edge `args` names of the clip it names to its time, hiding audio or showing hidden
/// audio again, as dragging the upper part of the edge does; it stops at the clips beside it and
/// at the end of the audio the clip has.
fn trim(project: &mut Project, args: &Json) -> Result<Json, String> {
    change_edge(project, args, ("Trim Clip", "Trimmed a clip"), trimmed)
}

/// Moves the edge `args` names of the clip it names to its time and stretches the clip's audio to
/// fit, keeping its pitch, as Alt and a drag on the edge does; it stops at the clips beside it.
fn stretch_clip(project: &mut Project, args: &Json) -> Result<Json, String> {
    change_edge(
        project,
        args,
        ("Stretch Clip", "Stretched a clip"),
        stretched,
    )
}

/// Changes the clip `args` names with `change`, given the edge it names, how many frames the clip
/// lasts with that edge moved and the track's rate, as one step of the history of `name` and
/// `description`.
fn change_edge(
    project: &mut Project,
    args: &Json,
    (name, description): (&str, &str),
    change: fn(&mut Clip, Edge, usize, f64),
) -> Result<Json, String> {
    let ((track, at), edge) = edge_at(project, args)?;
    let track = &mut project.tracks[track];
    let (rate, frames) = (track.rate(), frames_with(track, at, edge));
    change(&mut track.clips[at], edge, frames, rate);
    project.push_step(name, description.to_string());
    Ok(Json::Null)
}

/// Makes `clip` last `frames` frames at `rate` by moving `edge` over its own audio and the audio
/// hidden beyond it, no further than that audio goes.
fn trimmed(clip: &mut Clip, edge: Edge, frames: usize, rate: f64) {
    let (before, after) = clip.hidden_frames();
    match edge.start {
        true => clip.show_from_start(frames.min(clip.frames() + before), rate),
        false => clip.show_to_end(frames.min(clip.frames() + after)),
    }
}

/// Makes `clip` last `frames` frames at `rate` by stretching its audio, keeping its pitch, with
/// `edge` moving and the other edge staying; the audio hidden beyond it no longer lines up, so it
/// is dropped.
fn stretched(clip: &mut Clip, edge: Edge, frames: usize, rate: f64) {
    let end = clip.end(rate);
    clip.channels = stretch(&clip.channels, frames, true);
    clip.hidden = Hidden::default();
    if edge.start {
        clip.start = end - frames as f64 / rate;
    }
}
