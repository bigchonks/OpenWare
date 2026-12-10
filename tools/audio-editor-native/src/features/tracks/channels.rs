//! Joining two mono tracks into a stereo track, swapping and splitting a stereo track's channels,
//! and mixing stereo tracks down to mono (audio.track-format).

use super::target;
use crate::model::edit::render;
use crate::model::project::{Clip, Project, Track};
use crate::model::session::Command;
use crate::shared::{json::Json, mix::resample};

pub const CHANNEL_COMMANDS: [Command; 5] = [
    Command::new("track.make-stereo", make_stereo),
    Command::new("track.swap-channels", swap_channels),
    Command::new("track.split-stereo", split_stereo),
    Command::new("track.split-stereo-to-mono", split_to_mono),
    Command::new("tracks.mix-stereo-to-mono", mix_to_mono),
];

/// Whether the track at `index` of `tracks` is mono with a mono track below it, which Make Stereo
/// Track joins.
pub fn joinable(tracks: &[Track], index: usize) -> bool {
    let mono = |at: usize| tracks.get(at).is_some_and(|track| track.channels == 1);
    mono(index) && mono(index + 1)
}

/// Joins the mono track `args` names with the mono track below it as its left and right
/// channels, as Make Stereo Track does; the stereo track keeps the upper one's name and mix.
fn make_stereo(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = target(project, args)?;
    if !joinable(&project.tracks, index) {
        return Err("Make Stereo Track needs a mono track with a mono track below it.".to_string());
    }
    let taps = project.preferences.taps("highQualitySampleRateConverter");
    let right = project.tracks.remove(index + 1);
    let left = &mut project.tracks[index];
    left.clips = joined(left, &right, taps);
    left.channels = 2;
    let description = format!(
        "Joined '{}' and '{}' into a stereo track",
        left.name, right.name
    );
    project.focus = project.focus.map(|at| if at > index { at - 1 } else { at });
    project.selection.anchor = None;
    project.push_step("Make Stereo Track", description);
    Ok(Json::Null)
}

/// The clips of the mono track `left` with the audio of the mono track `right` as their right
/// channel: clip by clip where the two tracks' clips line up, else each track's audio over the
/// time of both as one clip, the right one resampled to the left one's rate through a filter
/// `taps` wide.
fn joined(left: &Track, right: &Track, taps: f64) -> Vec<Clip> {
    let same =
        |(one, other): (&Clip, &Clip)| one.start == other.start && one.frames() == other.frames();
    let pairs = left.clips.iter().zip(&right.clips);
    let count = left.clips.len() == right.clips.len();
    if left.rate == right.rate && count && pairs.clone().all(same) {
        let pair = |(one, other): (&Clip, &Clip)| {
            let channels = [&one.channels[..], &other.channels].concat();
            Clip::new(one.name.clone(), one.start, channels)
        };
        return pairs.map(pair).collect();
    }
    let clips = left.clips.iter().chain(&right.clips);
    let start = clips.map(|clip| clip.start).fold(f64::INFINITY, f64::min);
    let span = (start, left.end().max(right.end()));
    let mut channels = render(&left.clips, left.rate(), span, 1);
    let frames = channels.first().map_or(0, Vec::len);
    let other = render(&right.clips, right.rate(), span, 1).concat();
    let mut other = resample(&other, (right.rate, left.rate), taps);
    other.resize(frames, 0.0);
    channels.push(other);
    let name = left.clips.first().map_or(&left.name, |clip| &clip.name);
    let name = name.clone();
    vec![Clip::new(name, start, channels)]
}

/// The index of the stereo track `args` names.
fn stereo(project: &Project, args: &Json) -> Result<usize, String> {
    let index = target(project, args)?;
    let track = &project.tracks[index];
    match track.channels {
        2 => Ok(index),
        _ => Err(format!("'{}' is not a stereo track.", track.name)),
    }
}

/// Swaps the left and right channels of the stereo track `args` names.
fn swap_channels(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = stereo(project, args)?;
    let track = &mut project.tracks[index];
    let clips = track.clips.iter_mut();
    clips.for_each(|clip| clip.channels.reverse());
    let description = format!("Swapped the channels of '{}'", track.name);
    project.push_step("Swap Stereo Channels", description);
    Ok(Json::Null)
}

fn split_stereo(project: &mut Project, args: &Json) -> Result<Json, String> {
    split(project, args, (100.0, "Split Stereo Track"))
}

fn split_to_mono(project: &mut Project, args: &Json) -> Result<Json, String> {
    split(project, args, (0.0, "Split Stereo to Mono"))
}

/// Puts a mono track of each channel of the stereo track `args` names in its place, the left one
/// panned `pan` percent to the left and the right one as far to the right, as the step `name`.
fn split(project: &mut Project, args: &Json, (pan, name): (f64, &str)) -> Result<Json, String> {
    let index = stereo(project, args)?;
    let track = &project.tracks[index];
    let description = format!("Split '{}' into mono tracks", track.name);
    let pair = [channel_track(track, 0, -pan), channel_track(track, 1, pan)];
    project.tracks.splice(index..=index, pair);
    project.focus = project.focus.map(|at| if at > index { at + 1 } else { at });
    project.selection.anchor = None;
    project.push_step(name, description);
    Ok(Json::Null)
}

/// A mono track of the channel `channel` of `track`, panned to `pan` percent.
fn channel_track(track: &Track, channel: usize, pan: f64) -> Track {
    let clip = |clip: &Clip| {
        let channels = clip.channels.get(channel).cloned().into_iter().collect();
        Clip::new(clip.name.clone(), clip.start, channels)
    };
    let mut mono = Track::empty(&track.name, track.rate, 1);
    mono.clips = track.clips.iter().map(clip).collect();
    (mono.selected, mono.format, mono.color) = (track.selected, track.format, track.color);
    mono.mix = track.mix;
    mono.mix.pan = pan;
    mono
}

/// Averages the channels of each selected stereo track into a mono track, as Mix Stereo Down to
/// Mono does.
fn mix_to_mono(project: &mut Project, _: &Json) -> Result<Json, String> {
    let chosen = |track: &&mut Track| track.selected && track.channels == 2;
    let tracks: Vec<&mut Track> = project.tracks.iter_mut().filter(chosen).collect();
    if tracks.is_empty() {
        return Err("Select a stereo track to mix down to mono.".to_string());
    }
    for track in tracks {
        track.channels = 1;
        track.clips.iter_mut().for_each(average);
    }
    let description = "Mixed the selected stereo tracks down to mono".to_string();
    project.push_step("Mix Stereo Down to Mono", description);
    Ok(Json::Null)
}

/// Makes `clip` mono, each sample the average of its channels'.
fn average(clip: &mut Clip) {
    let count = clip.channels.len().max(1) as f32;
    let sum = |frame: usize| {
        clip.channels
            .iter()
            .map(|channel| channel[frame])
            .sum::<f32>()
    };
    let mono = (0..clip.frames()).map(|frame| sum(frame) / count).collect();
    clip.channels = vec![mono];
}
