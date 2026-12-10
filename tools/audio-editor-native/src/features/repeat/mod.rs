//! Repeat, which adds copies of the selected audio straight after it (audio.repeat).

#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::project::{Project, Track};
use crate::model::session::Command;
use crate::shared::json::Json;
use crate::shared::time::format_time;
use openware_native::text::t_with;

/// The most frames a track's audio may run to, which the copies must keep within.
const MOST_FRAMES: f64 = i32::MAX as f64;

/// Repeat, in Effect > Special; its dialog applies it.
pub const REPEAT: Effect = Effect {
    fields: &[Field::number(
        "numberOfRepeatsToAdd",
        "Number of repeats to add",
        (1.0, MOST_FRAMES),
    )
    .at(1.0)
    .plain()
    .whole()],
    refuses,
    note: Some(lengths),
    ..Effect::immediate(
        "Repeat",
        "effect.repeat",
        "Special",
        Process::Resize(repeat),
    )
};

pub const COMMANDS: [Command; 1] = [Command::applies(&REPEAT)];

/// The selection's length and its length with the copies added, which the dialog shows.
fn lengths(project: &Project, settings: &Json) -> String {
    let length = project.selection.end - project.selection.start;
    let new = length * (number(settings, "numberOfRepeatsToAdd") + 1.0);
    let (length, new) = (format_time(length), format_time(new));
    t_with(
        "Current selection length: {length}\nNew selection length: {new}",
        &[("length", &length), ("new", &new)],
    )
}

/// Apply is disabled while the copies would make a selected track's audio longer than it may be.
fn refuses(project: &Project, settings: &Json) -> Option<String> {
    let length = project.selection.end - project.selection.start;
    let copies = number(settings, "numberOfRepeatsToAdd") + 1.0;
    let selected = project.tracks.iter().filter(|track| track.selected);
    let frames = selected.map(|track| (track.end() + length * copies) * track.rate());
    let too_long = frames.fold(0.0, f64::max) > MOST_FRAMES;
    too_long.then(|| "So many repeats would make the audio too long.".to_string())
}

/// Inserts Number of repeats to add copies of the track's audio from `start` to `end` straight
/// after it, each joining the clip it touches, and gives where the last copy ends.
fn repeat(track: &mut Track, (start, end): (f64, f64), settings: &Json) -> f64 {
    let piece = track.copy(start, end);
    let rate = track.rate();
    let length = ((end * rate).round() - (start * rate).round()) / rate;
    let mut at = start + length;
    for _ in 0..number(settings, "numberOfRepeatsToAdd") as usize {
        track.insert(at, &piece, (start, end));
        at += length;
    }
    at
}
