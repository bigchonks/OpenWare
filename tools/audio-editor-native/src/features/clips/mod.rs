//! Splitting, joining, detaching, renaming and selecting clips (audio.clips), and moving, trimming
//! and stretching them (audio.clip-move).
//! Also aligning (audio.align), labeled audio (audio.labeled-audio) and envelopes (audio.envelope).

mod align;
mod dragging;
mod envelope;
mod labeled;
mod moving;
#[cfg(test)]
mod moving_tests;
#[cfg(test)]
mod tests;
mod title;

pub use align::ALIGN_COMMANDS;
pub use dragging::{clip_drags, track_shift};
pub use envelope::{ENVELOPE_COMMANDS, envelope_drag, envelope_shapes};
pub use labeled::LABELED_COMMANDS;
pub use moving::MOVE_COMMANDS;
pub use title::{begin_rename, clip_items, double_click, paste_item, title_bar};

use crate::model::project::{Clip, Project, Track};
use crate::model::session::Command;
use crate::model::{clip::joined_envelope, edit::render};
use crate::shared::json::Json;

pub const COMMANDS: [Command; 6] = [
    Command::new("clip.split", split),
    Command::new("clip.split-new", split_new),
    Command::new("clip.join", join),
    Command::new("clip.detach-at-silences", detach_at_silences),
    Command::new("clip.rename", rename),
    Command::new("select.clip", select_clip),
];

/// The shortest run of digital silence that Detach at Silences removes, in seconds.
const SHORTEST_SILENCE: f64 = 0.01;

/// The clips a command acts on, by track and index: the one `args` names, or else those the
/// selected time touches on the selected tracks.
fn chosen(project: &Project, args: &Json) -> Result<Vec<(usize, usize)>, String> {
    let named = project.named_clip(args)?;
    Ok(named.map_or_else(|| project.selected_clips(), |clip| vec![clip]))
}

/// Splits the chosen clips at the selection's start and end, or at the cursor.
fn split(project: &mut Project, args: &Json) -> Result<Json, String> {
    let times = [project.selection.start, project.selection.end];
    let spans: Vec<(usize, f64, f64)> = chosen(project, args)?
        .into_iter()
        .map(|(track, at)| {
            let track_rate = project.tracks[track].rate();
            let clip = &project.tracks[track].clips[at];
            (track, clip.start, clip.end(track_rate))
        })
        .collect();
    for (track, from, to) in spans {
        let inside = times.into_iter().filter(|time| from < *time && *time < to);
        inside.for_each(|time| project.tracks[track].split_at(time));
    }
    project.push_step("Split", "Split clips".to_string());
    Ok(Json::Null)
}

/// Moves the selected audio of each selected track onto a new track at the same time, leaving a
/// gap where it was.
fn split_new(project: &mut Project, _: &Json) -> Result<Json, String> {
    let (start, end) = (project.selection.start, project.selection.end);
    if end <= start {
        return Ok(Json::Null);
    }
    let mut moved = Vec::new();
    for track in project.tracks.iter_mut().filter(|track| track.selected) {
        moved.push(track.copy(start, end));
        track.lift(start, end);
    }
    moved.into_iter().for_each(|track| project.add_track(track));
    project.push_step("Split New", "Split to a new track".to_string());
    Ok(Json::Null)
}

/// Joins the clips the selected time touches on each selected track into one clip, named after
/// the first, with silence in the gaps between them.
fn join(project: &mut Project, _: &Json) -> Result<Json, String> {
    let time = (project.selection.start, project.selection.end);
    let selected = project.tracks.iter_mut().filter(|track| track.selected);
    selected.for_each(|track| join_touched(track, time));
    project.push_step("Join", "Joined clips".to_string());
    Ok(Json::Null)
}

/// Joins `track`'s clips touching `time` into one named after the first, gaps silenced.
fn join_touched(track: &mut Track, time: (f64, f64)) {
    let clips = track.touched(time);
    let (Some(&first), Some(&last)) = (clips.first(), clips.last()) else {
        return;
    };
    let rate = track.rate();
    let span = (track.clips[first].start, track.clips[last].end(rate));
    let channels = render(&track.clips[first..=last], rate, span, track.channels);
    let mut joined = Clip::new(track.clips[first].name.clone(), span.0, channels);
    joined.envelope = joined_envelope(&track.clips[first..=last], span.0, rate);
    track.clips.splice(first..=last, [joined]);
}

/// The runs of digital silence in every channel of `clip` from frame `from` to frame `to`, each as
/// its first frame and the frame after it, when at least `shortest` frames long.
fn silences(clip: &Clip, (from, to): (usize, usize), shortest: usize) -> Vec<(usize, usize)> {
    let silent = |frame: usize| clip.channels.iter().all(|channel| channel[frame] == 0.0);
    let flags: Vec<bool> = (from..to).map(silent).collect();
    let (mut at, mut runs) = (from, Vec::new());
    for run in flags.chunk_by(|a, b| a == b) {
        if run[0] && run.len() >= shortest {
            runs.push((at, at + run.len()));
        }
        at += run.len();
    }
    runs
}

/// Removes the runs of digital silence inside the selected time from each selected track, leaving
/// the audio around them as separate clips.
fn detach_at_silences(project: &mut Project, _: &Json) -> Result<Json, String> {
    let time = (project.selection.start, project.selection.end);
    let selected = project.tracks.iter_mut().filter(|track| track.selected);
    selected.for_each(|track| detach_silences(track, time));
    project.push_step("Detach at Silences", "Detached at silences".to_string());
    Ok(Json::Null)
}

/// Removes `track`'s digital silence in `start..end`, splitting the rest into clips.
fn detach_silences(track: &mut Track, (start, end): (f64, f64)) {
    let rate = track.rate();
    let shortest = (SHORTEST_SILENCE * rate).round() as usize;
    let mut gaps = Vec::new();
    for clip in &track.clips {
        let frame = |time: f64| {
            ((time - clip.start) * rate)
                .round()
                .clamp(0.0, clip.frames() as f64)
        };
        let time = |frame: usize| clip.start + frame as f64 / rate;
        let runs = silences(clip, (frame(start) as usize, frame(end) as usize), shortest);
        gaps.extend(runs.into_iter().map(|(from, to)| (time(from), time(to))));
    }
    gaps.into_iter().for_each(|(from, to)| track.lift(from, to));
}

/// Renames the chosen clips.
fn rename(project: &mut Project, args: &Json) -> Result<Json, String> {
    let name = args.get("name").and_then(Json::as_str);
    let name = name.ok_or("clip.rename needs the clip's new name.")?;
    for (track, at) in chosen(project, args)? {
        project.tracks[track].clips[at].name = name.to_string();
    }
    project.push_step("Rename Clip", format!("Renamed a clip to {name}"));
    Ok(Json::Null)
}

/// Selects exactly the time of the clip `args` names, on its track alone.
fn select_clip(project: &mut Project, args: &Json) -> Result<Json, String> {
    let named = project.named_clip(args)?;
    let (track, at) = named.ok_or("select.clip needs a track and a clip.")?;
    let rate = project.tracks[track].rate();
    let clip = &project.tracks[track].clips[at];
    (project.selection.start, project.selection.end) = (clip.start, clip.end(rate));
    project.selection.anchor = Some(track);
    for (index, each) in project.tracks.iter_mut().enumerate() {
        each.selected = index == track;
    }
    Ok(Json::Null)
}
