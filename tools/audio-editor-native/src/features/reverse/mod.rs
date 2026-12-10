//! Reverse, which plays the selected audio backwards, sample for sample (audio.reverse).

#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Process};
use crate::model::project::Track;
use crate::model::session::Command;
use crate::shared::json::Json;

/// Reverse, in Effect > Special; its menu item applies it at once, with no dialog.
pub const REVERSE: Effect = Effect::immediate(
    "Reverse",
    "effect.reverse",
    "Special",
    Process::Track(reverse),
);

pub const COMMANDS: [Command; 1] = [Command::applies(&REVERSE)];

/// Mirrors the track's audio from `start` to `end` in time: each clip there, split at the
/// selection's edges first, plays backwards and moves to the place its mirror image takes, so the
/// last selected sample comes first.
fn reverse(track: &mut Track, (start, end): (f64, f64), _: &Json) {
    track.split_at(start);
    track.split_at(end);
    let rate = track.rate();
    let inside = track
        .clips
        .iter_mut()
        .filter(|clip| (start..end).contains(&clip.middle(rate)));
    for clip in inside {
        clip.channels
            .iter_mut()
            .for_each(|samples| samples.reverse());
        clip.start = start + end - clip.end(rate);
    }
    track.clips.sort_by(|a, b| a.start.total_cmp(&b.start));
}
