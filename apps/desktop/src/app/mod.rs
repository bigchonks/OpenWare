//! The Suite app's window: the sections at the side, the apps of the chosen section, and the
//! dialogs over them.

mod dialogs;
mod format;
mod icon;
mod list;
mod tile;

use std::sync::Arc;
use std::time::{Duration, Instant};

use eframe::egui::{
    self, CentralPanel, Key, KeyboardShortcut, Modifiers, Panel, ThemePreference, Ui,
};
use suite_native::text::{t, t_with};
use suite_native::ui;

use crate::model::folders::Folders;
use crate::model::launch;
use crate::model::rows::{Row, Standing};
use crate::model::session::{Session, View};

/// How often the platform is asked again while the window is open.
const REFRESH: Duration = Duration::from_secs(30 * 60);
const SIDEBAR: f32 = 208.0;

const CHECK_KEYS: KeyboardShortcut = KeyboardShortcut::new(Modifiers::COMMAND, Key::R);
const PREFERENCES_KEYS: KeyboardShortcut = KeyboardShortcut::new(Modifiers::COMMAND, Key::Comma);
const SEARCH_KEYS: KeyboardShortcut = KeyboardShortcut::new(Modifiers::COMMAND, Key::F);
const QUIT_KEYS: KeyboardShortcut = KeyboardShortcut::new(Modifiers::COMMAND, Key::Q);

/// A part of the catalog the sidebar lists.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Section {
    All,
    Desktop,
    Browser,
    Installed,
    Updates,
}

impl Section {
    const EACH: [Self; 5] = [
        Self::All,
        Self::Desktop,
        Self::Browser,
        Self::Installed,
        Self::Updates,
    ];

    fn key(self) -> &'static str {
        match self {
            Self::All => "section.all",
            Self::Desktop => "section.desktop",
            Self::Browser => "section.browser",
            Self::Installed => "section.installed",
            Self::Updates => "section.updates",
        }
    }

    pub(crate) fn holds(self, row: &Row) -> bool {
        match self {
            Self::All => true,
            Self::Desktop => row.standing != Standing::Browser,
            Self::Browser => row.standing == Standing::Browser,
            Self::Installed => row.standing.on_disk(),
            Self::Updates => row.standing == Standing::Outdated,
        }
    }
}

/// Whether an app's name, description or project holds every word of a search.
pub(crate) fn matches(row: &Row, search: &str) -> bool {
    let text = format!("{} {} {}", row.name, row.description, row.project).to_lowercase();
    search
        .to_lowercase()
        .split_whitespace()
        .all(|word| text.contains(word))
}

pub(crate) struct Window {
    session: Arc<Session>,
    section: Section,
    search: String,
    focus_search: bool,
    /// The app whose details window is open.
    details: Option<String>,
    /// The app the person is asked whether to remove.
    removing: Option<String>,
    preferences: bool,
    about: bool,
    refreshed: Instant,
    theme: String,
}

impl Window {
    fn new(context: &egui::Context) -> Self {
        let waker = context.clone();
        let session = Session::open(Folders::of_person(), move || waker.request_repaint());
        let window = Self {
            session: Arc::new(session),
            section: Section::All,
            search: String::new(),
            focus_search: false,
            details: None,
            removing: None,
            preferences: false,
            about: false,
            refreshed: Instant::now(),
            theme: String::new(),
        };
        window.refresh();
        window
    }

    /// Does `work` on a thread of its own, since everything a session does blocks.
    pub(crate) fn work(&self, work: impl FnOnce(&Session) + Send + 'static) {
        let session = self.session.clone();
        std::thread::spawn(move || work(&session));
    }

    fn refresh(&self) {
        // Why it failed is kept by the session, which the window shows.
        self.work(|session| drop(session.refresh()));
    }

    /// Installs every update, one after the other.
    fn update_all(&self, view: &View) {
        let outdated = view
            .rows
            .iter()
            .filter(|row| row.standing == Standing::Outdated);
        let ids: Vec<String> = outdated.map(|row| row.id.clone()).collect();
        self.work(move |session| {
            for id in ids {
                drop(session.install(&id));
            }
        });
    }

    /// One window floats over the apps at a time: the preferences take the place of an app's details.
    fn show_preferences(&mut self) {
        self.details = None;
        self.preferences = true;
    }

    pub(crate) fn show_details(&mut self, id: &str) {
        self.preferences = false;
        self.details = Some(id.to_owned());
    }

    fn open_apps_folder(&self) {
        let folder = self.session.folders().apps.clone();
        // The folder is made when the first app is installed; an empty one opens until then.
        let _ = std::fs::create_dir_all(&folder);
        let _ = launch::reveal(&folder);
    }

    fn apply_theme(&mut self, context: &egui::Context, view: &View) {
        if self.theme == view.preferences.theme {
            return;
        }
        self.theme.clone_from(&view.preferences.theme);
        context.set_theme(match self.theme.as_str() {
            "light" => ThemePreference::Light,
            "dark" => ThemePreference::Dark,
            _ => ThemePreference::System,
        });
    }

    fn shortcuts(&mut self, context: &egui::Context) {
        let pressed =
            |keys: &KeyboardShortcut| context.input_mut(|input| input.consume_shortcut(keys));
        if pressed(&CHECK_KEYS) {
            self.refresh();
        }
        if pressed(&PREFERENCES_KEYS) {
            self.show_preferences();
        }
        if pressed(&SEARCH_KEYS) {
            self.focus_search = true;
        }
        if pressed(&QUIT_KEYS) {
            context.send_viewport_cmd(egui::ViewportCommand::Close);
        }
    }

    fn menus(&mut self, ui: &mut Ui, view: &View) {
        let updates = view
            .rows
            .iter()
            .any(|row| row.standing == Standing::Outdated);
        ui::menu_bar(ui, |ui| {
            ui::menu(ui, &t("menu.file"), |ui| {
                if ui::menu_item(ui, &t("menu.check"), Some(&CHECK_KEYS)).clicked() {
                    self.refresh();
                }
                ui.add_enabled_ui(updates, |ui| {
                    if ui::menu_item(ui, &t("action.update-all"), None).clicked() {
                        self.update_all(view);
                    }
                });
                ui.separator();
                if ui::menu_item(ui, &t("menu.apps-folder"), None).clicked() {
                    self.open_apps_folder();
                }
                if ui::menu_item(ui, &t("menu.preferences"), Some(&PREFERENCES_KEYS)).clicked() {
                    self.show_preferences();
                }
                ui.separator();
                if ui::menu_item(ui, &t("menu.quit"), Some(&QUIT_KEYS)).clicked() {
                    ui.ctx().send_viewport_cmd(egui::ViewportCommand::Close);
                }
            });
            ui::menu(ui, &t("menu.view"), |ui| {
                for section in Section::EACH {
                    if ui::radio_item(ui, &t(section.key()), self.section == section).clicked() {
                        self.section = section;
                    }
                }
            });
            ui::menu(ui, &t("menu.help"), |ui| {
                if ui::menu_item(ui, &t("menu.about"), None).clicked() {
                    self.about = true;
                }
            });
        });
    }

    fn sidebar(&mut self, ui: &mut Ui, view: &View) {
        ui.add_space(ui::size("space-3"));
        let names: Vec<String> = Section::EACH
            .iter()
            .map(|section| {
                let count = view.rows.iter().filter(|row| section.holds(row)).count();
                let name = t(section.key());
                // The number of updates is why the person looks there, so it is in the name.
                match (section, count) {
                    (Section::Updates, 1..) => {
                        t_with("section.counted", &[("name", &name), ("count", &count)])
                    }
                    _ => name,
                }
            })
            .collect();
        let names: Vec<&str> = names.iter().map(String::as_str).collect();
        let chosen = Section::EACH.iter().position(|each| *each == self.section);
        if let Some(picked) = ui::list(ui, &t("section.name"), &names, chosen) {
            self.section = Section::EACH[picked];
        }
    }

    fn status(&self, ui: &mut Ui, view: &View) {
        let channel = t(&format!("channel.{}", view.preferences.channel.as_str()));
        let checked = match (view.loading, view.checked) {
            (true, _) => t("status.checking"),
            (false, Some(when)) => format::ago(when.elapsed().unwrap_or_default()),
            (false, None) => t("status.unchecked"),
        };
        let text = t_with(
            "status.line",
            &[("channel", &channel), ("checked", &checked)],
        );
        ui::status(ui, &t("status.name"), &text);
    }
}

impl eframe::App for Window {
    fn ui(&mut self, ui: &mut Ui, _frame: &mut eframe::Frame) {
        let context = ui.ctx().clone();
        let view = self.session.view();
        self.apply_theme(&context, &view);
        self.shortcuts(&context);
        if self.refreshed.elapsed() >= REFRESH && !view.loading {
            self.refreshed = Instant::now();
            self.refresh();
        }
        Panel::top("menu bar").show(ui, |ui| self.menus(ui, &view));
        Panel::bottom("status bar").show(ui, |ui| self.status(ui, &view));
        Panel::left("sections")
            .resizable(false)
            .exact_size(SIDEBAR)
            .show(ui, |ui| self.sidebar(ui, &view));
        CentralPanel::default().show(ui, |ui| self.apps(ui, &view));
        self.dialogs(&context, &view);
        // The time since the platform answered is shown in minutes, and the next check is due.
        context.request_repaint_after(Duration::from_secs(30));
    }
}

/// Opens the window and returns when it is closed.
pub fn run() -> eframe::Result {
    let name = t("app.name");
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title(&name)
            .with_app_id("suite")
            .with_inner_size([1040.0, 680.0])
            .with_min_inner_size([760.0, 480.0])
            .with_icon(icon::icon()),
        ..Default::default()
    };
    eframe::run_native(
        &name,
        options,
        Box::new(|creation| {
            ui::install(&creation.egui_ctx);
            Ok(Box::new(Window::new(&creation.egui_ctx)))
        }),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(name: &str, standing: Standing) -> Row {
        Row {
            id: name.to_lowercase().replace(' ', "-"),
            name: name.to_owned(),
            description: "Edits sound files.".to_owned(),
            project: "audio".to_owned(),
            standing,
            installed: None,
            version: None,
            size: 0,
            changes: Vec::new(),
            listed: None,
        }
    }

    #[test]
    fn a_section_holds_the_apps_that_stand_as_it_says() {
        let held = |standing| {
            let row = row("Wave editor", standing);
            Section::EACH.map(|section| section.holds(&row))
        };
        assert_eq!(held(Standing::Browser), [true, false, true, false, false]);
        assert_eq!(held(Standing::Available), [true, true, false, false, false]);
        assert_eq!(held(Standing::Installed), [true, true, false, true, false]);
        assert_eq!(held(Standing::Outdated), [true, true, false, true, true]);
        assert_eq!(held(Standing::Withdrawn), [true, true, false, true, false]);
        assert_eq!(held(Standing::Elsewhere), [true, true, false, false, false]);
    }

    #[test]
    fn a_search_finds_an_app_that_holds_every_word() {
        let row = row("Wave editor", Standing::Available);
        for found in ["", "wave", "EDITOR wave", "sound", "audio edit"] {
            assert!(matches(&row, found), "{found}");
        }
        for missed in ["pdf", "wave pdf"] {
            assert!(!matches(&row, missed), "{missed}");
        }
    }
}
