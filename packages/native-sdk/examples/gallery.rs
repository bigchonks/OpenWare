//! Every control of `openware_native::ui` in one window, laid out as a tool lays out its own: a menu
//! bar, toolbars, a side panel with a form, a workspace and a status bar.
//!
//! Run it to see the controls: `cargo run --offline --example gallery`. `OPENWARE_THEME=light` or
//! `dark` picks the theme. The crate's acceptance test drives it over the accessibility interface,
//! and reads what each control did from the file OPENWARE_COMMAND_LOG names.

use eframe::egui::{
    self, CentralPanel, Key, KeyboardShortcut, Modifiers, Panel, ScrollArea, Theme, Ui,
};
use openware_native::text::{Catalogs, t};
use openware_native::{icons, text, ui};
use std::io::Write;

/// The gallery's own texts: the two that show a change of language.
const TEXTS: Catalogs = Catalogs::new(&[
    (
        "en",
        r#"{"gallery.language": "Language", "gallery.greeting": "Hello"}"#,
    ),
    (
        "de",
        r#"{"gallery.language": "Sprache", "gallery.greeting": "Hallo"}"#,
    ),
]);

const FORMATS: [&str; 4] = ["WAV", "FLAC", "MP3", "Ogg Vorbis"];
const TABS: [&str; 3] = ["Clips", "Messages", "Empty"];

struct Gallery {
    playing: bool,
    looping: bool,
    muted: bool,
    snap: bool,
    rate: usize,
    format: usize,
    threshold: f64,
    channels: f64,
    speed: f64,
    title: String,
    trim: bool,
    tab: usize,
    exporting: bool,
    message: bool,
    mixer: bool,
    gain: f64,
    step: usize,
    search: String,
    last: String,
}

impl Gallery {
    fn new() -> Self {
        Self {
            playing: false,
            looping: true,
            muted: false,
            snap: true,
            rate: 0,
            format: 0,
            threshold: -12.0,
            channels: 2.0,
            speed: 1.0,
            title: String::from("Morning session"),
            trim: false,
            tab: 0,
            exporting: false,
            message: false,
            mixer: false,
            gain: 0.0,
            step: 0,
            search: String::new(),
            last: String::from("Ready"),
        }
    }

    /// Notes what a control did, as a tool runs a command.
    fn ran(&mut self, command: &str) {
        self.last = command.to_owned();
        let Some(path) = std::env::var_os("OPENWARE_COMMAND_LOG") else {
            return;
        };
        let log = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(path);
        if let Ok(mut log) = log {
            // The log is for the test alone, so a line that cannot be written is left out.
            let _ = writeln!(log, "{command}");
        }
    }

    fn menus(&mut self, ui: &mut Ui) {
        let import = KeyboardShortcut::new(Modifiers::COMMAND, Key::I);
        let export = KeyboardShortcut::new(Modifiers::COMMAND | Modifiers::SHIFT, Key::E);
        ui::menu_bar(ui, |ui| {
            ui::menu(ui, "File", |ui| {
                if ui::menu_item(ui, "Import", Some(&import)).clicked() {
                    self.ran("file.import");
                }
                ui::submenu(ui, "Export", |ui| {
                    if ui::menu_item(ui, "Export Audio", Some(&export)).clicked() {
                        self.exporting = true;
                        self.ran("file.export");
                    }
                    if ui::menu_item(ui, "Export Labels", None).clicked() {
                        self.ran("file.export-labels");
                    }
                });
                ui.separator();
                if ui::menu_item(ui, "Show Message", None).clicked() {
                    self.message = true;
                    self.ran("help.message");
                }
            });
            ui::menu(ui, "View", |ui| {
                if ui::check_item(ui, "Snap to Grid", self.snap, None).clicked() {
                    self.snap = !self.snap;
                    self.ran("view.snap");
                }
                if ui::menu_item(ui, "Mixer", None).clicked() {
                    self.mixer = true;
                    self.ran("view.mixer");
                }
                ui.separator();
                for (index, rate) in ["44100 Hz", "48000 Hz", "96000 Hz"].into_iter().enumerate() {
                    if ui::radio_item(ui, rate, self.rate == index).clicked() {
                        self.rate = index;
                        self.ran("view.rate");
                    }
                }
            });
        });
    }

    fn toolbars(&mut self, ui: &mut Ui) {
        let space = KeyboardShortcut::new(Modifiers::NONE, Key::Space);
        let undo = KeyboardShortcut::new(Modifiers::COMMAND, Key::Z);
        ui::toolbars(ui, |ui| {
            ui::toolbar(ui, "Transport", |ui| {
                let icon = [icons::PLAY, icons::PAUSE][usize::from(self.playing)];
                if ui::icon_button(ui, icon, "Play", Some(&space)).clicked() {
                    self.playing = !self.playing;
                    self.ran("transport.play");
                }
                if ui::icon_button(ui, icons::SQUARE, "Stop", None).clicked() {
                    self.playing = false;
                    self.ran("transport.stop");
                }
                ui::icon_button(ui, icons::SKIP_BACK, "Skip to Start", None);
                ui::icon_button(ui, icons::SKIP_FORWARD, "Skip to End", None);
                if ui::toggle_icon_button(ui, icons::REPEAT, "Loop", self.looping, None).clicked() {
                    self.looping = !self.looping;
                    self.ran("transport.loop");
                }
            });
            ui::toolbar(ui, "Edit", |ui| {
                if ui::icon_button(ui, icons::UNDO_2, "Undo", Some(&undo)).clicked() {
                    self.ran("edit.undo");
                }
                ui.add_enabled_ui(false, |ui| ui::icon_button(ui, icons::REDO_2, "Redo", None));
                ui::icon_button(ui, icons::SCISSORS, "Cut", None);
                ui::icon_button(ui, icons::TRASH_2, "Delete", None);
            });
            ui::toolbar(ui, "Zoom", |ui| {
                ui::icon_button(ui, icons::ZOOM_IN, "Zoom In", None);
                ui::icon_button(ui, icons::ZOOM_OUT, "Zoom Out", None);
            });
            ui::toolbar(ui, "Play-at-Speed", |ui| {
                let slider = ui::Slider::new("Playback speed", &mut self.speed, 0.25..=4.0);
                if slider.step(0.25).show(ui).changed() {
                    self.ran("transport.playback-speed");
                }
                ui.label(format!("{:.2}x", self.speed));
            });
        });
    }

    fn settings(&mut self, ui: &mut Ui) {
        ui.heading("Settings");
        ui::language_dropdown(ui, &t("gallery.language"));
        ui::button(ui, &t("gallery.greeting"));
        let mut ran = Vec::new();
        ui::form(ui, "Settings", |form| {
            let threshold = ui::Number::new("Threshold", &mut self.threshold, -60.0..=0.0);
            if form.number(threshold.step(0.5).unit("dB")).changed() {
                ran.push("effect.threshold");
            }
            let channels = ui::Number::new("Channels", &mut self.channels, 1.0..=8.0);
            if form.number(channels).changed() {
                ran.push("effect.channels");
            }
            if let Some(picked) = form.dropdown("Format", &FORMATS, self.format) {
                self.format = picked;
                ran.push("export.format");
            }
            if form.text("Title", &mut self.title).changed() {
                ran.push("export.title");
            }
            if form.checkbox("Trim blank space", &mut self.trim).changed() {
                ran.push("export.trim");
            }
        });
        for (index, rate) in ["Mono", "Stereo"].into_iter().enumerate() {
            if ui::radio(ui, rate, usize::from(self.channels > 1.0) == index).clicked() {
                self.channels = index as f64 + 1.0;
                ran.push("effect.layout");
            }
        }
        ui.add_space(ui::size("space-4"));
        ui.horizontal(|ui| {
            if ui::primary_button(ui, "Export").clicked() {
                self.exporting = true;
                ran.push("file.export");
            }
            if ui::toggle_button(ui, "Mute", !self.playing).clicked() {
                ran.push("track.mute");
            }
            if ui::danger_button(ui, "Delete Track").clicked() {
                ran.push("track.delete");
            }
        });
        ui.add_enabled_ui(false, |ui| ui::button(ui, "Collapse all tracks"));
        ui::hint(ui, "A button is as wide as its name.");
        for command in ran {
            self.ran(command);
        }
    }

    fn workspace(&mut self, ui: &mut Ui) {
        if let Some(picked) = ui::tabs(ui, "Workspace", &TABS, self.tab) {
            self.tab = picked;
            self.ran("view.tab");
        }
        ui.separator();
        ui::tab_panel(ui, TABS[self.tab], |ui| match self.tab {
            0 => {
                ui::table(ui, "Clips", &["Clip", "Track", "Length"], |ui| {
                    for (clip, track, length) in [
                        ("Intro", "Guitar", "0:12.400"),
                        ("Verse", "Guitar", "0:48.125"),
                        ("Take 3", "Voice", "1:04.900"),
                    ] {
                        ui.label(clip);
                        ui.label(track);
                        ui.monospace(length);
                        ui.end_row();
                    }
                });
                ui.add_space(ui::size("space-4"));
                ui::progress(ui, "Export progress", Some(0.4));
            }
            1 => {
                ui::notice(ui, ui::Notice::Info, "Tip", "Hold Shift to play once.");
                ui::notice(ui, ui::Notice::Success, "Exported", "Saved song.wav.");
                ui::notice(
                    ui,
                    ui::Notice::Warning,
                    "Clipping",
                    "Track 2 clips at 0:31.",
                );
                ui::notice(
                    ui,
                    ui::Notice::Danger,
                    "Import failed",
                    "The file is not audio.",
                );
            }
            _ => ui::empty_state(
                ui,
                icons::AUDIO_LINES,
                "No tracks",
                "Import audio to begin.",
            ),
        });
    }

    fn dialogs(&mut self, context: &egui::Context) {
        if self.exporting {
            let shown = ui::dialog(context, "Export Audio", |ui| {
                ui::form(ui, "Export Audio", |form| {
                    if let Some(picked) = form.dropdown("File type", &FORMATS, self.format) {
                        self.format = picked;
                    }
                    form.text("File name", &mut self.title);
                    form.checkbox("Trim blank space before the first clip", &mut self.trim);
                });
                ui::dialog_buttons(ui, "Export", !self.title.is_empty())
            });
            if shown.dismissed || shown.inner.is_some() {
                self.exporting = false;
            }
            if shown.inner == Some(ui::Choice::Apply) {
                self.ran("export.run");
            }
        }
        if self.message && ui::message_dialog(context, "Import failed", "The file is not audio.") {
            self.message = false;
        }
        let mut open = self.mixer;
        ui::window(context, "Mixer", &mut open, |ui| self.mixer(ui));
        self.mixer = open;
    }

    /// The floating window: a fader with a small button beside it, a search field and a list.
    fn mixer(&mut self, ui: &mut Ui) {
        ui.horizontal(|ui| {
            let fader = ui::Slider::new("Track gain", &mut self.gain, -36.0..=36.0);
            if fader.step(1.0).vertical().length(140.0).show(ui).changed() {
                self.ran("mixer.gain");
            }
            ui.vertical(|ui| {
                ui.horizontal(|ui| {
                    ui.label(format!("{:+.0} dB", self.gain));
                    if ui::small_icon_button(ui, icons::ROTATE_CCW, "Reset gain").clicked() {
                        self.gain = 0.0;
                        self.ran("mixer.reset");
                    }
                    let mute = (icons::VOLUME_X, "Mute track");
                    if ui::small_toggle_icon_button(ui, mute.0, mute.1, self.muted).clicked() {
                        self.muted = !self.muted;
                        self.ran("mixer.mute");
                    }
                    ui::icon_menu(ui, icons::CHEVRON_DOWN, "Track menu", |ui| {
                        if ui::menu_item(ui, "Rename", None).clicked() {
                            self.ran("track.rename");
                        }
                    });
                });
                let search = ui::TextField::new("Search steps", &mut self.search);
                if search.width(180.0).hint("Search").show(ui).changed() {
                    self.ran("mixer.search");
                }
                let steps = ["Import tone.wav", "Fade In", "Normalize", "Trim"];
                if let Some(picked) = ui::list(ui, "Manage history", &steps, Some(self.step)) {
                    self.step = picked;
                    self.ran("history.go");
                }
            });
        });
    }
}

impl eframe::App for Gallery {
    fn ui(&mut self, ui: &mut Ui, _frame: &mut eframe::Frame) {
        Panel::top("menu bar").show(ui, |ui| self.menus(ui));
        Panel::top("toolbars").show(ui, |ui| self.toolbars(ui));
        Panel::bottom("status bar").show(ui, |ui| {
            let last = self.last.clone();
            ui::status(ui, "Status", &last);
        });
        Panel::left("settings").show(ui, |ui| {
            ScrollArea::vertical().show(ui, |ui| self.settings(ui));
        });
        CentralPanel::default().show(ui, |ui| self.workspace(ui));
        self.dialogs(ui.ctx());
    }
}

fn main() -> eframe::Result {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("Openware controls")
            .with_inner_size([1024.0, 640.0]),
        ..Default::default()
    };
    text::install("openware-gallery", TEXTS);
    let app = |creation: &eframe::CreationContext| {
        ui::install(&creation.egui_ctx);
        match std::env::var("OPENWARE_THEME").as_deref() {
            Ok("light") => creation.egui_ctx.set_theme(Theme::Light),
            Ok("dark") => creation.egui_ctx.set_theme(Theme::Dark),
            _ => {}
        }
        Gallery::new()
    };
    eframe::run_native(
        "Openware controls",
        options,
        Box::new(|c| Ok(Box::new(app(c)))),
    )
}
