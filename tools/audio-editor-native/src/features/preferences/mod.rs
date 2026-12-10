//! Changing the editor's settings in Preferences (audio.preferences). The settings and the
//! language are kept between sessions; Project sample rate sets the rate of the open project.

mod dialog;
mod shortcut_file;
mod shortcuts_page;
#[cfg(test)]
mod tests;

pub use dialog::{preferences_dialog, preferences_item, preferences_key, preferences_open};
pub use shortcuts_page::capturing_keys;

use crate::model::preferences::PROJECT_RATE;
use crate::model::{project::Project, session::Command};
use crate::shared::json::Json;
use openware_native::text;

pub const COMMANDS: [Command; 2] = [
    Command::new("preferences.set", set),
    Command::new("preferences.language", language),
];

/// Changes the settings `args` names, as OK in Preferences does, and Project sample rate sets the
/// rate of the open project; with Auto-fit track height on, the tracks fit the track area. It
/// rejects, changing nothing, when a value does not fit its setting.
fn set(project: &mut Project, args: &Json) -> Result<Json, String> {
    let Json::Object(members) = args else {
        return Err("preferences.set takes an object of settings.".to_string());
    };
    let rate = args.get(PROJECT_RATE.arg).map(project_rate).transpose()?;
    let others = members.iter().filter(|(key, _)| key != PROJECT_RATE.arg);
    project
        .preferences
        .change(&Json::Object(others.cloned().collect()))?;
    if let Some(rate) = rate.filter(|rate| *rate != project.rate) {
        project.rate = rate;
        project.modified = true;
    }
    Ok(Json::Null)
}

/// The rate in Hz Project sample rate gives as `value`, which must be one it offers.
fn project_rate(value: &Json) -> Result<u32, String> {
    let rate = PROJECT_RATE.accepts(value).and_then(|rate| rate.as_index());
    let rate = rate.ok_or_else(|| format!("{value} Hz is not a project sample rate."))?;
    Ok(rate as u32)
}

/// Shows the editor in the language whose code `args` gives from then on, as Language on the
/// Interface page does, and keeps the choice. A code that is not one of Openware's languages is
/// rejected and changes nothing.
fn language(_project: &mut Project, args: &Json) -> Result<Json, String> {
    let code = args.get("language").and_then(Json::as_str);
    let code = code.ok_or("preferences.language needs the code of a language.")?;
    text::set_language(code)?;
    Ok(Json::Null)
}
