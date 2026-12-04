//! What opens over the apps: an app's details, the question before an app is removed, the
//! preferences, the wait for the browser while signing in, and the About box.

use eframe::egui::{self, Align, Layout, RichText, ScrollArea, Ui, vec2};
use openware_native::text::{t, t_with};
use openware_native::ui;
use openware_native::updates::{Change, Channel};

use super::{Window, format, tile};
use crate::model::rows::Row;
use crate::model::session::View;

const CHANNELS: [Channel; 2] = [Channel::Stable, Channel::Preview];
/// How tall the list of an app's versions is before it scrolls.
const CHANGES: f32 = 220.0;

/// One version of an app's What's New: what it added and what it fixed.
fn change(ui: &mut Ui, change: &Change) {
    let muted = ui::color(ui, "text-muted");
    ui.horizontal(|ui| {
        ui.label(
            RichText::new(t_with("details.version", &[("version", &change.version)])).strong(),
        );
        ui.label(
            RichText::new(format::day(&change.date))
                .small()
                .color(muted),
        );
    });
    for (title, items) in [
        ("details.added", &change.added),
        ("details.fixed", &change.fixed),
    ] {
        if items.is_empty() {
            continue;
        }
        ui.label(RichText::new(t(title)).small().color(muted));
        for item in items {
            ui.horizontal_wrapped(|ui| {
                ui.label("\u{2022}");
                ui.label(item);
            });
        }
    }
    if change.added.is_empty() && change.fixed.is_empty() {
        ui::hint(ui, &t("details.no-changes"));
    }
    ui.add_space(ui::size("space-3"));
}

/// An app's details. True when the person presses Close.
fn details(ui: &mut Ui, row: &Row) -> bool {
    ui.set_width(460.0);
    ui.horizontal(|ui| {
        tile::show(ui, &row.name, &row.project, 56.0);
        ui.add_space(ui::size("space-2"));
        ui.vertical(|ui| {
            ui.add_space(ui::size("space-1"));
            if row.description.is_empty() {
                ui::hint(ui, &t("details.no-description"));
            } else {
                ui.label(&row.description);
            }
        });
    });
    ui.add_space(ui::size("space-3"));
    let size = format::bytes(row.size);
    let facts = [
        (
            "details.installed",
            row.installed.as_deref().filter(|_| row.standing.on_disk()),
        ),
        ("details.latest", row.version.as_deref()),
        ("details.size", (row.size > 0).then_some(size.as_str())),
    ];
    ui::form(ui, &t("details.facts"), |form| {
        for (name, value) in facts {
            if let Some(value) = value {
                form.row(&t(name), |ui| ui.label(value));
            }
        }
    });
    ui.add_space(ui::size("space-4"));
    ui.label(RichText::new(t("details.changes")).strong());
    ui.add_space(ui::size("space-1"));
    if row.changes.is_empty() {
        ui::hint(ui, &t("details.no-changes"));
    } else {
        // A window gives a scrolling part only the room left over, so it asks for its own.
        let area = ScrollArea::vertical()
            .max_height(CHANGES)
            .min_scrolled_height(CHANGES);
        area.show(ui, |ui| {
            for each in &row.changes {
                change(ui, each);
            }
        });
    }
    ui.add_space(ui::size("space-3"));
    let end = Layout::right_to_left(Align::Center);
    let room = vec2(ui.available_width(), ui::size("control-height"));
    ui.allocate_ui_with_layout(room, end, |ui| ui::button(ui, &t("action.close")).clicked())
        .inner
}

impl Window {
    pub(super) fn dialogs(&mut self, context: &egui::Context, view: &View) {
        self.details_window(context, view);
        self.removal(context, view);
        self.preferences_window(context, view);
        self.signing_in(context, view);
        if self.about {
            let text = t_with("about.text", &[("version", &self.session.version())]);
            if ui::message_dialog(context, &t("menu.about"), &text) {
                self.about = false;
            }
        }
    }

    fn details_window(&mut self, context: &egui::Context, view: &View) {
        let shown = self.details.as_ref();
        let Some(row) = shown.and_then(|id| view.rows.iter().find(|row| &row.id == id)) else {
            self.details = None;
            return;
        };
        let mut open = true;
        let closed = ui::window(context, &row.name, &mut open, |ui| details(ui, row));
        if !open || closed == Some(true) {
            self.details = None;
        }
    }

    /// Asks before an app is removed, since its program is deleted.
    fn removal(&mut self, context: &egui::Context, view: &View) {
        let asked = self.removing.as_ref();
        let Some(row) = asked.and_then(|id| view.rows.iter().find(|row| &row.id == id)) else {
            self.removing = None;
            return;
        };
        let name = t_with("remove.title", &[("name", &row.name)]);
        let shown = ui::dialog(context, &name, |ui| {
            ui.label(t("remove.text"));
            ui::dialog_buttons(ui, &t("action.uninstall"), true)
        });
        if shown.inner == Some(ui::Choice::Apply) {
            let id = row.id.clone();
            self.work(move |session| drop(session.uninstall(&id)));
        }
        if shown.dismissed || shown.inner.is_some() {
            self.removing = None;
        }
    }

    /// While a sign-in waits for the browser: what to do there, and the ways on when the
    /// browser did not open.
    fn signing_in(&mut self, context: &egui::Context, view: &View) {
        let Some(address) = &view.signing_in else {
            return;
        };
        let shown = ui::dialog(context, &t("account.waiting.title"), |ui| {
            ui.set_max_width(400.0);
            ui.label(t("account.waiting.text"));
            ui.add_space(ui::size("space-2"));
            ui::hint(ui, &t("account.waiting.hint"));
            ui.add_space(ui::size("space-2"));
            ui.horizontal(|ui| {
                // The field only shows the link: what is typed into it is not kept.
                let mut link = address.clone();
                ui::TextField::new(&t("account.waiting.link"), &mut link)
                    .width(250.0)
                    .show(ui);
                if ui::button(ui, &t("account.waiting.copy")).clicked() {
                    ui.ctx().copy_text(address.clone());
                }
            });
            ui::dialog_buttons(ui, &t("account.waiting.reopen"), true)
        });
        match shown.inner {
            Some(ui::Choice::Apply) => self.work(|session| drop(session.reopen_sign_in())),
            Some(ui::Choice::Cancel) => self.session.cancel_sign_in(),
            None if shown.dismissed => self.session.cancel_sign_in(),
            None => {}
        }
    }

    fn preferences_window(&mut self, context: &egui::Context, view: &View) {
        let mut open = self.preferences;
        let chosen = &view.preferences;
        ui::window(context, &t("menu.preferences"), &mut open, |ui| {
            ui.set_width(420.0);
            let channels = CHANNELS.map(|channel| t(&format!("channel.{}", channel.as_str())));
            let channels: Vec<&str> = channels.iter().map(String::as_str).collect();
            let mut shortcuts = chosen.shortcuts;
            let menu = if cfg!(windows) {
                "preferences.shortcuts-start"
            } else {
                "preferences.shortcuts"
            };
            ui::form(ui, &t("menu.preferences"), |form| {
                let language = t("preferences.language");
                form.row(&language, |ui| ui::language_dropdown(ui, &language));
                let channel = CHANNELS
                    .iter()
                    .position(|channel| *channel == chosen.channel);
                if let Some(picked) =
                    form.dropdown(&t("preferences.channel"), &channels, channel.unwrap_or(0))
                {
                    self.session.set_channel(CHANNELS[picked]);
                    self.refresh();
                    self.work(|session| session.tell_channel());
                }
            });
            ui::hint(ui, &t("preferences.channel-hint"));
            ui.add_space(ui::size("space-3"));
            if ui::checkbox(ui, &t(menu), &mut shortcuts).changed() {
                self.work(move |session| session.set_shortcuts(shortcuts));
            }
            ui.add_space(ui::size("space-3"));
            let folder = self.session.folders().apps.to_string_lossy().into_owned();
            ui::hint(ui, &t_with("preferences.folder", &[("folder", &folder)]));
            if ui::button(ui, &t("menu.apps-folder")).clicked() {
                self.open_apps_folder();
            }
        });
        self.preferences = open;
    }
}
