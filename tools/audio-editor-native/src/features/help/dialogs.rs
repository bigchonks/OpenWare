//! The Help menu's dialogs: Quick Help, Keyboard Shortcuts, Audio Device Info and About.

use super::{Row, searched};
use crate::model::{devices::Devices, tool::NAME};
use crate::shared::{chosen_files::picked_file, text::translate};
use eframe::egui::{ScrollArea, Ui};
use openware_native::files::{self, Ask};
use openware_native::{text::t, text::t_with, ui};

/// What Quick Help explains, step by step, a line for each step.
const QUICK_HELP: [&str; 5] = [
    "1. Import audio with File > Import > Audio (Ctrl+Shift+I).",
    "2. Select audio by dragging across a track, or select all of it with Ctrl+A.",
    "3. Play the selection, or from the cursor, with Space; Space again stops.",
    "4. Edit the selection with Cut (Ctrl+X), Copy (Ctrl+C), Paste (Ctrl+V) and Delete (Ctrl+K), or change it with an effect from the Effect menu.",
    "5. Export the result with File > Export Audio (Ctrl+Shift+E).",
];

/// A dialog of the Help menu.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Dialog {
    QuickHelp,
    KeyboardShortcuts,
    DeviceInfo,
    About,
}

/// The dialog of the Help menu open over the main window, if one is, and what Keyboard Shortcuts'
/// Search holds.
#[derive(Default)]
pub struct Window {
    open: Option<Dialog>,
    search: String,
}

impl Window {
    pub fn open(&mut self, dialog: Dialog) {
        (self.open, self.search) = (Some(dialog), String::new());
    }

    pub fn is_open(&self) -> bool {
        self.open.is_some()
    }

    /// Shows the open dialog until its button or Escape closes it: Keyboard Shortcuts lists
    /// `rows`, and Audio Device Info describes `devices`.
    pub fn show(&mut self, ui: &Ui, rows: fn() -> Vec<Row>, devices: &Devices) {
        let closed = match self.open {
            None => return,
            Some(Dialog::QuickHelp) => {
                let steps = QUICK_HELP.map(translate);
                let (title, text) = (t("Quick Help"), steps.join("\n"));
                ui::message_dialog(ui.ctx(), &title, &text)
            }
            Some(Dialog::About) => {
                let text = format!("{} {}", translate(NAME), openware_native::version());
                ui::message_dialog(ui.ctx(), &t("About"), &text)
            }
            Some(Dialog::DeviceInfo) => device_info(ui, &report(devices)),
            Some(Dialog::KeyboardShortcuts) => self.shortcuts(ui, &rows()),
        };
        if closed {
            self.open = None;
        }
    }

    /// Keyboard Shortcuts: a Search textbox over the rows it keeps, grouped by menu, and Close.
    fn shortcuts(&mut self, ui: &Ui, rows: &[Row]) -> bool {
        let shown = ui::dialog(ui.ctx(), &t("Keyboard Shortcuts"), |ui| {
            let search = t("Search");
            ui::TextField::new(&search, &mut self.search)
                .hint(&search)
                .show(ui);
            ScrollArea::vertical().max_height(360.0).show(ui, |ui| {
                let headers = [t("Menu"), t("Command"), t("Shortcut")];
                let headers = headers.each_ref().map(String::as_str);
                ui::table(ui, &t("Keyboard shortcuts"), &headers, |ui| {
                    let mut menu = "";
                    for row in searched(rows, &self.search) {
                        ui.label(if row.menu == menu {
                            String::new()
                        } else {
                            translate(row.menu)
                        });
                        ui.label(translate(row.name));
                        ui.label(row.shortcuts().join(", "));
                        ui.end_row();
                        menu = row.menu;
                    }
                });
            });
            ui::button(ui, &t("Close")).clicked()
        });
        shown.inner || shown.dismissed
    }
}

/// The dialog Save of Audio Device Info opens, by the name it is kept under.
const SAVE: &str = "help.devices";

/// Audio Device Info, showing `text`, with a Save button that writes the text to a file the
/// system's save dialog names, and OK. True once OK or Escape closes it.
fn device_info(ui: &Ui, text: &str) -> bool {
    let shown = ui::dialog(ui.ctx(), &t("Audio Device Info"), |ui| {
        ui.label(text);
        ui.horizontal(|ui| {
            if ui::button(ui, &t("Save")).clicked() {
                let ask = Ask::new(t("Save")).named("audio-devices.txt");
                files::ask(SAVE, files::save(&ask));
            }
            if let Some(path) = picked_file(SAVE) {
                let _ = files::write(path, text.as_bytes());
            }
            ui::primary_button(ui, &t("OK")).clicked()
        })
        .inner
    });
    let closed = shown.inner || shown.dismissed;
    if closed {
        files::give_up(SAVE);
    }
    closed
}

/// What Audio Device Info says: the audio host, and its devices, the chosen ones marked, and how
/// many channels recording takes.
fn report(devices: &Devices) -> String {
    let list = |heading: String, found: &[String], chosen: &Option<String>| {
        let lines = found
            .iter()
            .map(|device| match chosen.as_ref() == Some(device) {
                true => format!("  {}", t_with("{device} (chosen)", &[("device", device)])),
                false => format!("  {device}"),
            });
        format!("{heading}\n{}", lines.collect::<Vec<_>>().join("\n"))
    };
    let found = &devices.found;
    [
        t_with("Host: {host}", &[("host", &devices.host)]),
        list(t("Playback devices:"), &found.playback, &devices.playback),
        list(
            t("Recording devices:"),
            &found.recording,
            &devices.recording,
        ),
        t_with(
            "Recording channels: {channels}",
            &[("channels", &devices.channels)],
        ),
    ]
    .join("\n")
}
