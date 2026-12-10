//! Choosing how recording names tracks, monitors input and plays other tracks
//! (audio.record-options): the Recording page of Preferences, which recording follows,
//! Transport > Transport Options' switches, and the Sound Activated Record dialog.

mod options_menu;
#[cfg(test)]
mod tests;

pub use options_menu::{recording_options_items, setting_level, sound_activation_dialog};

use crate::model::preferences::HEAR_OTHER_TRACKS;
use crate::model::{project::Project, session::Command};
use crate::shared::json::Json;

pub const COMMANDS: [Command; 1] = [Command::new(
    "transport.hear-other-tracks",
    hear_other_tracks,
)];

/// Turns Hear other tracks while recording on with `on` true or off with false, as Transport
/// Options > Hear other tracks during recording does, and the other way round without `on`. It
/// rejects an `on` that is not true or false.
fn hear_other_tracks(project: &mut Project, args: &Json) -> Result<Json, String> {
    let now = project.preferences.checked(HEAR_OTHER_TRACKS);
    let on = match args.get("on") {
        None => !now,
        Some(Json::Bool(on)) => *on,
        Some(other) => return Err(format!("{other} is not true or false.")),
    };
    let change = Json::object([(HEAR_OTHER_TRACKS, Json::Bool(on))]);
    project.preferences.change(&change)?;
    Ok(Json::Null)
}
