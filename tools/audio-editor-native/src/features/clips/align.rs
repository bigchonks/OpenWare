//! Tracks > Align and Sort (audio.align).

use super::moving::shift_track;
use crate::model::{project::Project, project::Track, session::Command};
use crate::shared::json::Json;
use std::{cmp::Ordering, mem};

pub const ALIGN_COMMANDS: [Command; 10] = [
    Command::new("tracks.align-end-to-end", end_to_end),
    Command::new("tracks.align-together", together),
    Command::new("tracks.align-start-to-zero", start_to_zero),
    Command::new("tracks.align-start-to-cursor", start_to_cursor),
    Command::new(
        "tracks.align-start-to-selection-end",
        start_to_selection_end,
    ),
    Command::new("tracks.align-end-to-cursor", end_to_cursor),
    Command::new("tracks.align-end-to-selection-end", end_to_selection_end),
    Command::new("tracks.move-selection-with-tracks", move_selection),
    Command::new("tracks.sort-by-start", sort_by_start),
    Command::new("tracks.sort-by-name", sort_by_name),
];

/// New starts from selection and track spans.
type Placing = fn((f64, f64), &[(f64, f64)]) -> Vec<f64>;

fn aligned(track: &Track) -> bool {
    track.audio_selected() && !track.clips.is_empty()
}

/// One-step move to `place`'s starts (min 0); may move the selection.
fn align(project: &mut Project, name: &str, place: Placing) -> Result<Json, String> {
    let tracks = project.tracks.iter().filter(|track| aligned(track));
    let spans: Vec<_> = tracks.map(|x| (x.clips[0].start, x.end())).collect();
    let starts = place((project.selection.start, project.selection.end), &spans);
    let tracks = project.tracks.iter_mut().filter(|track| aligned(track));
    let moved: Vec<f64> = (tracks.zip(starts))
        .map(|(track, to)| {
            let from = track.clips[0].start;
            shift_track(track, to - from);
            track.clips[0].start - from
        })
        .collect();
    if project.move_selection_with_tracks {
        let by = moved.first().copied().unwrap_or_default();
        project.selection.start += by;
        project.selection.end += by;
    }
    project.push_step(name, format!("Aligned tracks: {name}"));
    Ok(Json::Null)
}

fn ending_at(time: f64, spans: &[(f64, f64)]) -> Vec<f64> {
    spans.iter().map(|(from, to)| time - (to - from)).collect()
}

fn end_to_end(project: &mut Project, _: &Json) -> Result<Json, String> {
    align(project, "Align End to End", |_, spans| {
        let mut next = spans.first().map_or(0.0, |span| span.0);
        let each = spans.iter();
        each.map(|(start, end)| {
            let at = next;
            next += end - start;
            at
        })
        .collect()
    })
}

fn together(project: &mut Project, _: &Json) -> Result<Json, String> {
    align(project, "Align Together", |_, spans| {
        let sum: f64 = spans.iter().map(|span| span.0).sum();
        vec![sum / spans.len().max(1) as f64; spans.len()]
    })
}

fn start_to_zero(project: &mut Project, _: &Json) -> Result<Json, String> {
    align(project, "Start to Zero", |_, spans| vec![0.0; spans.len()])
}

fn start_to_cursor(project: &mut Project, _: &Json) -> Result<Json, String> {
    let name = "Start to Cursor/Selection Start";
    align(project, name, |(start, _), spans| vec![start; spans.len()])
}

fn start_to_selection_end(project: &mut Project, _: &Json) -> Result<Json, String> {
    let name = "Start to Selection End";
    align(project, name, |(_, end), spans| vec![end; spans.len()])
}

fn end_to_cursor(project: &mut Project, _: &Json) -> Result<Json, String> {
    let name = "End to Cursor/Selection Start";
    align(project, name, |(start, _), spans| ending_at(start, spans))
}

fn end_to_selection_end(project: &mut Project, _: &Json) -> Result<Json, String> {
    let name = "End to Selection End";
    align(project, name, |(_, end), spans| ending_at(end, spans))
}

/// Sets or flips Move Selection with Tracks.
fn move_selection(project: &mut Project, args: &Json) -> Result<Json, String> {
    project.move_selection_with_tracks = match args.get("on") {
        Some(Json::Bool(on)) => *on,
        _ => !project.move_selection_with_tracks,
    };
    Ok(Json::Null)
}

/// One-step stable sort; focus follows its track.
fn sort(project: &mut Project, name: &str, order: fn(&Track, &Track) -> Ordering) -> Json {
    let tracks = mem::take(&mut project.tracks).into_iter();
    let mut tracks: Vec<_> = tracks.enumerate().collect();
    tracks.sort_by(|(_, a), (_, b)| order(a, b));
    let was = |focus: usize| tracks.iter().position(|(at, _)| *at == focus);
    project.focus = project.focus.and_then(was);
    project.tracks = tracks.into_iter().map(|(_, track)| track).collect();
    project.push_step(name, format!("Tracks sorted {name}"));
    Json::Null
}

/// Audio or first-label start; empty sorts last.
fn start(track: &Track) -> f64 {
    let label = track.labels.as_ref().and_then(|labels| labels.first());
    let clip = track.clips.first().map(|clip| clip.start);
    clip.or(label.map(|label| label.start)).unwrap_or(f64::MAX)
}

fn sort_by_start(project: &mut Project, _: &Json) -> Result<Json, String> {
    Ok(sort(project, "By Start Time", |a, b| {
        start(a).total_cmp(&start(b))
    }))
}

fn sort_by_name(project: &mut Project, _: &Json) -> Result<Json, String> {
    Ok(sort(project, "By Name", |a, b| {
        a.name.to_lowercase().cmp(&b.name.to_lowercase())
    }))
}
