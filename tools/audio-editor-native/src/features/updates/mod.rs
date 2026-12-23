//! Seeing the installed version and updating the editor from inside it (audio.updates). The
//! check, the download and the installation run through the openware-native crate.

mod dialog;
#[cfg(test)]
mod tests;

pub use dialog::{SoftwareUpdate, restart};

use crate::model::session::Command;
use crate::model::tool::TOOL;
use crate::model::updates::{Status, Updates};
use crate::shared::json::Json;
use openware_native::updates::{Channel, Check, Updater};

/// Check for Updates and Check Now, the Update channel, and Update and Restart.
pub const COMMANDS: [Command; 3] = [
    Command::updates("help.check-for-updates", check),
    Command::updates("updates.channel", choose_channel),
    Command::updates("updates.install", install),
];

/// Asks the chosen channel for its newest version. A site that cannot be reached leaves what the
/// last check found.
fn check(updates: &mut Updates, _: &Json) -> Result<Json, String> {
    let found = Updater::new(TOOL).check(updates.channel);
    let found = found.map_err(|problem| format!("Updates could not be checked. {problem}"))?;
    (updates.status, updates.offered) = match found {
        Check::Current { .. } => (Status::Current, None),
        Check::Available(update) => (Status::Available, Some(update)),
    };
    Ok(Json::Null)
}

/// Chooses the channel Software Update reads (channel: stable or preview).
fn choose_channel(updates: &mut Updates, args: &Json) -> Result<Json, String> {
    let name = args
        .get("channel")
        .and_then(Json::as_str)
        .unwrap_or_default();
    let unknown = |_| format!("{name} is not an update channel: choose stable or preview.");
    updates.choose(name.parse::<Channel>().map_err(unknown)?);
    Ok(Json::Null)
}

/// Downloads the offered version, verifies it and puts it in place of the editor's binary. A
/// download that fails a check installs nothing and leaves the version offered.
fn install(updates: &mut Updates, _: &Json) -> Result<Json, String> {
    let update = match &updates.offered {
        Some(update) if updates.can_install() => update,
        _ => return Err("No update can be installed now.".to_string()),
    };
    let mut heard = |progress| updates.set_downloaded(Some(progress));
    let installed = Updater::new(TOOL).install(update, &mut heard);
    updates.set_downloaded(None);
    installed.map_err(|problem| problem.to_string())?;
    updates.status = Status::Installed;
    Ok(Json::Null)
}
