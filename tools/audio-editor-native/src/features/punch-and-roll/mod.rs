//! Re-recording from a point after hearing a pre-roll (audio.punch-and-roll): Transport >
//! Recording > Punch and Roll Record, which follows the Pre-roll and Crossfade of the Recording
//! page of Preferences.

#[cfg(test)]
mod tests;

use crate::model::{devices::Devices, project::Project, session::Command};
use crate::shared::json::Json;

pub const COMMANDS: [Command; 1] = [Command::devices("transport.punch-and-roll", punch_and_roll)];

/// Plays the pre-roll before the cursor, the selection's start, then records from the cursor onto
/// the first selected audio track with as many channels as Recording Channels, replacing what
/// follows with a crossfade at the join; the selection becomes the cursor. It refuses while
/// playing or recording, without a recording device, or without such a track.
fn punch_and_roll(devices: &mut Devices, project: &mut Project, _: &Json) -> Result<Json, String> {
    project.can_record(devices)?;
    let track = project.punch_track(devices.channels)?;
    let cursor = project.selection.start;
    project.selection.end = cursor;
    project.punch_in(track, cursor, devices.input.clone());
    Ok(Json::Null)
}
