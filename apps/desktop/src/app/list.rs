//! The apps of the chosen section: one row for each, with what can be done to it.

use eframe::egui::{Align, Label, Layout, RichText, ScrollArea, Ui};
use suite_native::text::{t, t_with};
use suite_native::updates::Progress;
use suite_native::{icons, ui};

use super::{Section, Window, format, matches, tile};
use crate::model::rows::{Row, Standing};
use crate::model::session::{Activity, Own, View};

const TILE: f32 = 40.0;

/// The line under an app's name that says where it stands.
fn facts(row: &Row) -> String {
    let version = row.version.as_deref().unwrap_or_default();
    let installed = row.installed.as_deref().unwrap_or_default();
    let size = format::bytes(row.size);
    let values: [(&str, &dyn std::fmt::Display); 3] = [
        ("version", &version),
        ("installed", &installed),
        ("size", &size),
    ];
    let key = match row.standing {
        Standing::Browser => "facts.browser",
        Standing::Available if row.version.is_some() => "facts.available",
        Standing::Available | Standing::Elsewhere => "facts.elsewhere",
        Standing::Installed if row.installed.is_some() => "facts.installed",
        Standing::Installed => "facts.installed-unknown",
        Standing::Outdated if row.installed.is_some() => "facts.outdated",
        Standing::Outdated => "facts.outdated-unknown",
        Standing::Withdrawn => "facts.withdrawn",
    };
    t_with(key, &values)
}

fn fraction(progress: Progress) -> Option<f32> {
    (progress.total > 0).then(|| progress.received as f32 / progress.total as f32)
}

impl Window {
    pub(super) fn apps(&mut self, ui: &mut Ui, view: &View) {
        self.own_update(ui, view);
        self.heading(ui, view);
        if let Some(problem) = &view.problem {
            ui.horizontal(|ui| {
                ui::notice(ui, ui::Notice::Danger, &t("problem.name"), problem);
                if ui::button(ui, &t("action.retry")).clicked() {
                    self.refresh();
                }
            });
            ui.add_space(ui::size("space-2"));
        }
        let shown: Vec<&Row> = view
            .rows
            .iter()
            .filter(|row| self.section.holds(row) && matches(row, &self.search))
            .collect();
        if shown.is_empty() {
            return self.nothing(ui, view);
        }
        let area = ScrollArea::vertical().auto_shrink([false, false]);
        ui::region(ui, &t("apps.name"), |ui| {
            area.show(ui, |ui| {
                for row in shown {
                    self.row(ui, row, view);
                    ui.separator();
                }
            });
        });
    }

    /// The section's name, the search and the button that installs every update.
    fn heading(&mut self, ui: &mut Ui, view: &View) {
        ui.add_space(ui::size("space-2"));
        ui.horizontal(|ui| {
            ui.heading(t(self.section.key()));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let updates = view
                    .rows
                    .iter()
                    .any(|row| row.standing == Standing::Outdated);
                if updates && ui::primary_button(ui, &t("action.update-all")).clicked() {
                    self.update_all(view);
                }
                let name = t("search.name");
                let field = ui::TextField::new(&name, &mut self.search);
                let field = field.width(220.0).hint(&name).show(ui);
                if std::mem::take(&mut self.focus_search) {
                    field.request_focus();
                }
            });
        });
        ui.add_space(ui::size("space-2"));
        ui.separator();
    }

    /// What the list shows in place of rows: that it is loading, or why it is empty.
    fn nothing(&mut self, ui: &mut Ui, view: &View) {
        if view.loading && view.checked.is_none() {
            ui::progress(ui, &t("status.checking"), None);
            return ui::empty_state(
                ui,
                icons::REFRESH_CW,
                &t("empty.loading"),
                &t("empty.loading-hint"),
            );
        }
        let (icon, title, hint) = match self.section {
            _ if !self.search.trim().is_empty() => {
                (icons::SEARCH, "empty.search", "empty.search-hint")
            }
            Section::Installed => (icons::PACKAGE, "empty.installed", "empty.installed-hint"),
            Section::Updates => (icons::PACKAGE_CHECK, "empty.updates", "empty.updates-hint"),
            _ => (icons::LAYOUT_GRID, "empty.apps", "empty.apps-hint"),
        };
        ui::empty_state(ui, icon, &t(title), &t(hint));
    }

    fn row(&mut self, ui: &mut Ui, row: &Row, view: &View) {
        ui::group(ui, &row.name, |ui| {
            ui.add_space(ui::size("space-1"));
            ui.horizontal(|ui| {
                tile::show(ui, &row.name, &row.project, TILE);
                ui.add_space(ui::size("space-2"));
                // The actions are placed first, from the end, so the texts get the room left.
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    ui.add_space(ui::size("space-2"));
                    self.actions(ui, row, view);
                    ui.with_layout(Layout::top_down(Align::LEFT), |ui| texts(ui, row));
                });
            });
            if let Some(Activity::Installing(progress)) = view.busy.get(&row.id) {
                let name = t_with("row.installing", &[("name", &row.name)]);
                ui::progress(ui, &name, fraction(*progress));
            }
            if let Some(problem) = view.failures.get(&row.id) {
                let name = t_with("row.problem", &[("name", &row.name)]);
                ui::notice(ui, ui::Notice::Danger, &name, problem);
            }
            ui.add_space(ui::size("space-1"));
        });
    }

    /// What can be done to the app now, from the end of the row: its menu, then its buttons.
    fn actions(&mut self, ui: &mut Ui, row: &Row, view: &View) {
        let id = row.id.clone();
        self.more(ui, row);
        match view.busy.get(&row.id) {
            Some(Activity::Installing(progress)) => {
                let percent = (fraction(*progress).unwrap_or(0.0) * 100.0) as u32;
                let text = t_with("row.downloading", &[("percent", &percent)]);
                return drop(ui::status(ui, &t("row.activity"), &text));
            }
            Some(Activity::Removing) => {
                return drop(ui::status(ui, &t("row.activity"), &t("row.removing")));
            }
            None => {}
        }
        let (first, second) = match row.standing {
            Standing::Browser | Standing::Installed | Standing::Withdrawn => ("action.open", None),
            Standing::Available => ("action.install", None),
            Standing::Outdated => ("action.update", Some("action.open")),
            Standing::Elsewhere => ("action.page", None),
        };
        if ui::button(ui, &t(first)).clicked() {
            match row.standing {
                Standing::Available | Standing::Outdated => {
                    self.work(move |session| drop(session.install(&id)));
                }
                Standing::Elsewhere => self.work(move |session| drop(session.open_page(&id))),
                _ => self.work(move |session| drop(session.start(&id))),
            }
        } else if second.is_some_and(|second| ui::button(ui, &t(second)).clicked()) {
            let id = row.id.clone();
            self.work(move |session| drop(session.start(&id)));
        }
    }

    /// The row's menu of further actions.
    fn more(&mut self, ui: &mut Ui, row: &Row) {
        let name = t_with("row.more", &[("name", &row.name)]);
        ui::icon_menu(ui, icons::ELLIPSIS, &name, |ui| {
            if ui::menu_item(ui, &t("action.details"), None).clicked() {
                self.show_details(&row.id);
            }
            ui.add_enabled_ui(row.listed.is_some(), |ui| {
                if ui::menu_item(ui, &t("action.page"), None).clicked() {
                    let id = row.id.clone();
                    self.work(move |session| drop(session.open_page(&id)));
                }
            });
            if row.standing.on_disk() {
                ui.separator();
                if ui::menu_item(ui, &t("action.folder"), None).clicked() {
                    let folder = self.session.folders().app_folder(&row.id);
                    let _ = crate::model::launch::reveal(&folder);
                }
                if ui::menu_item(ui, &t("action.uninstall"), None).clicked() {
                    self.removing = Some(row.id.clone());
                }
            }
        });
    }

    /// The Suite app's own update, above the apps while there is one.
    fn own_update(&mut self, ui: &mut Ui, view: &View) {
        let (update, problem, progress) = match &view.own {
            Own::Current => return,
            Own::Available(update) => (update, None, None),
            Own::Failed(update, problem) => (update, Some(problem), None),
            Own::Installing(update, progress) => (update, None, Some(*progress)),
        };
        ui.add_space(ui::size("space-2"));
        ui.horizontal(|ui| {
            let text = t_with("own.available", &[("version", &update.version)]);
            ui::notice(ui, ui::Notice::Info, &t("own.name"), &text);
            let action = if update.installable() {
                "own.install"
            } else {
                "own.page"
            };
            let waiting = progress.is_some();
            ui.add_enabled_ui(!waiting, |ui| {
                if ui::button(ui, &t(action)).clicked() {
                    self.work(|session| drop(session.update_own()));
                }
            });
        });
        if let Some(progress) = progress {
            ui::progress(ui, &t("own.installing"), fraction(progress));
        }
        if let Some(problem) = problem {
            ui::notice(ui, ui::Notice::Danger, &t("own.problem"), problem);
        }
    }
}

/// An app's name, what it is for and where it stands.
fn texts(ui: &mut Ui, row: &Row) {
    ui.spacing_mut().item_spacing.y = 2.0;
    let muted = ui::color(ui, "text-muted");
    let name = RichText::new(&row.name)
        .strong()
        .size(ui::size("font-size-lg"));
    ui.add(Label::new(name).truncate());
    if !row.description.is_empty() {
        ui.add(Label::new(RichText::new(&row.description).color(muted)).truncate());
    }
    ui.add(Label::new(RichText::new(facts(row)).small().color(muted)).truncate());
}
