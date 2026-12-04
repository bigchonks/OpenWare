//! The Openware app's window: the sections at the side, the apps of the chosen section, and the
//! dialogs over them.

mod dialogs;
mod format;
mod icon;
mod list;
mod paint;
mod sidebar;
mod tile;

use std::sync::Arc;
use std::time::{Duration, Instant};

use eframe::egui::{
    self, CentralPanel, Frame, Key, KeyboardShortcut, Margin, Modifiers, Panel, ThemePreference, Ui,
};
use openware_native::text::{t, t_with};
use openware_native::ui;

use crate::model::folders::Folders;
use crate::model::launch;
use crate::model::rows::{Row, Standing};
use crate::model::session::{Session, View};

/// How often the platform is asked again while the window is open.
const REFRESH: Duration = Duration::from_secs(30 * 60);
const SIDEBAR: f32 = 224.0;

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
            Self::Desktop => !row.browser,
            Self::Browser => row.browser,
            Self::Installed => row.standing.on_disk(),
            Self::Updates => row.standing == Standing::Outdated,
        }
    }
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
        // The account is asked about beside the catalog, so neither waits for the other.
        self.work(Session::check_account);
    }

    /// Signs in through the browser. The dialog that waits shows while the session does.
    pub(crate) fn sign_in(&self) {
        self.work(|session| drop(session.sign_in(&mut |_| {})));
    }

    pub(crate) fn sign_out(&self) {
        self.work(|session| drop(session.sign_out()));
    }

    pub(crate) fn open_account_page(&self) {
        self.work(|session| drop(session.open_account_page()));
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
                if view.account.is_some() {
                    if ui::menu_item(ui, &t("account.page"), None).clicked() {
                        self.open_account_page();
                    }
                    if ui::menu_item(ui, &t("account.sign-out"), None).clicked() {
                        self.sign_out();
                    }
                } else {
                    ui.add_enabled_ui(view.signing_in.is_none(), |ui| {
                        if ui::menu_item(ui, &t("account.sign-in"), None).clicked() {
                            self.sign_in();
                        }
                    });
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
        self.shortcuts(&context);
        if self.refreshed.elapsed() >= REFRESH && !view.loading {
            self.refreshed = Instant::now();
            self.refresh();
        }
        Panel::top("menu bar").show(ui, |ui| self.menus(ui, &view));
        Panel::bottom("status bar").show(ui, |ui| self.status(ui, &view));
        let side = Frame::new()
            .fill(ui::color(ui, "surface-sunken"))
            .inner_margin(Margin::same(ui::size("space-3") as i8));
        Panel::left("sections")
            .resizable(false)
            .exact_size(SIDEBAR)
            .frame(side)
            .show(ui, |ui| self.sidebar(ui, &view));
        let page = Frame::new().fill(ui::color(ui, "bg"));
        CentralPanel::default()
            .frame(page)
            .show(ui, |ui| self.apps(ui, &view));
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
            .with_app_id("openware")
            .with_inner_size([1120.0, 720.0])
            .with_min_inner_size([760.0, 480.0])
            .with_icon(icon::icon()),
        ..Default::default()
    };
    eframe::run_native(
        &name,
        options,
        Box::new(|creation| {
            ui::install(&creation.egui_ctx);
            // The Openware app is dark only, as the website is.
            creation.egui_ctx.set_theme(ThemePreference::Dark);
            Ok(Box::new(Window::new(&creation.egui_ctx)))
        }),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(name: &str, standing: Standing, browser: bool) -> Row {
        Row {
            id: name.to_lowercase().replace(' ', "-"),
            name: name.to_owned(),
            description: "Edits sound files.".to_owned(),
            project: "audio".to_owned(),
            standing,
            browser,
            installed: None,
            version: None,
            offered: false,
            size: 0,
            changes: Vec::new(),
            listed: None,
        }
    }

    #[test]
    fn a_section_holds_the_apps_that_stand_as_it_says() {
        let held = |standing| {
            let row = row("Wave editor", standing, false);
            Section::EACH.map(|section| section.holds(&row))
        };
        // A browser app stays a browser app when its window is installed.
        let browser = |standing| {
            let row = row("PDF toolkit", standing, true);
            Section::EACH.map(|section| section.holds(&row))
        };
        assert_eq!(
            browser(Standing::Browser),
            [true, false, true, false, false]
        );
        assert_eq!(
            browser(Standing::Installed),
            [true, false, true, true, false]
        );
        assert_eq!(browser(Standing::Outdated), [true, false, true, true, true]);
        assert_eq!(
            browser(Standing::Withdrawn),
            [true, false, true, true, false]
        );
        assert_eq!(held(Standing::Available), [true, true, false, false, false]);
        assert_eq!(held(Standing::Installed), [true, true, false, true, false]);
        assert_eq!(held(Standing::Outdated), [true, true, false, true, true]);
        assert_eq!(held(Standing::Withdrawn), [true, true, false, true, false]);
        assert_eq!(held(Standing::Elsewhere), [true, true, false, false, false]);
    }
}
