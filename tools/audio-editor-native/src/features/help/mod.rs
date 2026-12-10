//! Quick help, the list of keyboard shortcuts, the audio devices' details and the About box
//! (audio.help).

mod dialogs;
#[cfg(test)]
mod tests;

pub use dialogs::{Dialog, Window};

use crate::model::updates::NAME;
use crate::model::{project::Project, session::Command};
use crate::shared::{json::Json, text::translate};
use eframe::egui::{KeyboardShortcut, ModifierNames};

/// Help > About. Help > Keyboard Shortcuts lists the menus' shortcuts, which the frame holds, so
/// it gives the command its rows.
pub const COMMANDS: [Command; 1] = [Command::new("help.about", about)];

/// A row of Keyboard Shortcuts: the menu it is grouped under, the command's name as its menu item
/// reads, and its shortcuts.
pub struct Row {
    pub menu: &'static str,
    pub name: &'static str,
    pub keys: Vec<KeyboardShortcut>,
}

impl Row {
    /// Its shortcuts as written on Windows and Linux, such as Ctrl+T.
    pub fn shortcuts(&self) -> Vec<String> {
        let written = |keys: &KeyboardShortcut| keys.format(&ModifierNames::NAMES, false);
        self.keys.iter().map(written).collect()
    }

    /// Whether its name, in English or in the language the editor is shown in, or one of its
    /// shortcuts holds `search`, in lowercase, ignoring case.
    fn holds(&self, search: &str) -> bool {
        let names = [self.name.to_string(), translate(self.name)];
        let mut texts = self.shortcuts().into_iter().chain(names);
        texts.any(|text| text.to_lowercase().contains(search))
    }
}

/// The rows Keyboard Shortcuts lists of `rows` while its Search holds `search`: those whose name
/// or shortcut holds it, ignoring case.
pub fn searched<'a>(rows: &'a [Row], search: &str) -> impl Iterator<Item = &'a Row> {
    let search = search.to_lowercase();
    rows.iter().filter(move |row| row.holds(&search))
}

/// What help.keyboard-shortcuts resolves with: the rows of `rows` the `search` argument keeps,
/// every row without it, each with its menu, name and shortcuts.
pub fn listed(rows: &[Row], args: &Json) -> Json {
    let search = args
        .get("search")
        .and_then(Json::as_str)
        .unwrap_or_default();
    let row = |row: &Row| {
        let shortcuts = row.shortcuts();
        Json::object([
            ("menu", row.menu.into()),
            ("name", row.name.into()),
            ("shortcuts", shortcuts.iter().map(String::as_str).collect()),
        ])
    };
    searched(rows, search).map(row).collect()
}

/// What the About dialog shows: the editor's name and its version.
fn about(_: &mut Project, _: &Json) -> Result<Json, String> {
    let version = ("version", openware_native::version().into());
    Ok(Json::object([("name", NAME.into()), version]))
}
