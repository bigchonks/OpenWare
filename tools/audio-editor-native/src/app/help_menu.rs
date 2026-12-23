//! The Help menu, with its dialogs.

use super::menus::Opens;
use crate::features::{help::Dialog, updates};
use crate::model::session::Request;
use crate::shared::json::Json;
use crate::shared::text::translate;
use eframe::egui::Ui;
use openware_native::{text::t, ui};

/// The Help menu, with Diagnostics after its first two: each item runs its command, if it has
/// one, and opens its dialog.
const HELP: [(&str, Option<&str>, Opens); 4] = [
    ("Quick Help", None, Opens::Help(Dialog::QuickHelp)),
    (
        "Keyboard Shortcuts",
        Some("help.keyboard-shortcuts"),
        Opens::Help(Dialog::KeyboardShortcuts),
    ),
    (
        "Check for Updates",
        Some("help.check-for-updates"),
        Opens::SoftwareUpdate,
    ),
    ("About", Some("help.about"), Opens::Help(Dialog::About)),
];

/// The Help menu, adding the command of the item chosen to `requests`; then the dialog it opens.
pub(super) fn help_menu(ui: &mut Ui, requests: &mut Vec<Request>) -> Option<Opens> {
    let mut opens = None;
    for (index, (name, command, dialog)) in HELP.into_iter().enumerate() {
        if index == 2 {
            ui::submenu(ui, &t("Diagnostics"), |ui| {
                let info = ui::menu_item(ui, &t("Audio Device Info"), None).clicked();
                opens = info.then_some(Opens::Help(Dialog::DeviceInfo)).or(opens);
            });
        }
        // A page of a browser is always the newest version, so it has no Software Update.
        if updates::COMMANDS.is_empty() && matches!(dialog, Opens::SoftwareUpdate) {
            continue;
        }
        if ui::menu_item(ui, &translate(name), None).clicked() {
            requests.extend(command.map(|command| (command, Json::Null)));
            opens = Some(dialog);
        }
    }
    opens
}
