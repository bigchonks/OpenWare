//! The apps of the chosen section: a card for each, with what can be done to it, under the
//! section's name and the search.

use eframe::egui::epaint::RectShape;
use eframe::egui::text::LayoutJob;
use eframe::egui::{
    Align, Align2, FontId, Frame, Label, Layout, Margin, RichText, ScrollArea, Sense, Shape,
    Stroke, StrokeKind, Ui, vec2,
};
use openware_native::text::{t, t_with};
use openware_native::updates::Progress;
use openware_native::{icons, ui};

use super::{Section, Window, format, paint, tile};
use crate::model::rows::{Row, Standing};
use crate::model::search::{Search, search};
use crate::model::session::{Activity, Own, View};

const TILE: f32 = 44.0;
/// The narrowest a card gets before the grid takes a column away, and the most columns there are.
const CARD: f32 = 300.0;
const COLUMNS: usize = 3;
const GAP: f32 = 16.0;
const RADIUS: f32 = 16.0;
/// The widest the search gets.
const SEARCH: f32 = 560.0;

/// Why a search lists an app whose own text does not match: the programs the search named, else
/// the search itself.
fn similarity(found: &Search, query: &str) -> String {
    if found.software.is_empty() {
        return t_with("search.related", &[("query", &query.trim())]);
    }
    let names = found.software[..found.software.len().min(2)].join(", ");
    t_with("search.similar", &[("names", &names)])
}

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
        paint::glow(ui.painter(), ui, ui.max_rect());
        let edge = ui::size("space-6") as i8;
        let margin = Margin {
            left: edge,
            right: edge,
            top: ui::size("space-5") as i8,
            bottom: 0,
        };
        Frame::new().inner_margin(margin).show(ui, |ui| {
            self.own_update(ui, view);
            let listed: Vec<&Row> = view
                .rows
                .iter()
                .filter(|row| self.section.holds(row))
                .collect();
            let found = search(listed.iter().copied(), &self.search);
            if let Some(problem) = &view.account_problem {
                ui.horizontal(|ui| {
                    ui::notice(ui, ui::Notice::Danger, &t("account.problem.name"), problem);
                    if ui::button(ui, &t("action.close")).clicked() {
                        self.session.dismiss_account_problem();
                    }
                });
                ui.add_space(ui::size("space-2"));
            }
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
            if found.matches.is_empty() {
                return self.nothing(ui, view);
            }
            let note = similarity(&found, &self.search);
            let shown: Vec<(&Row, bool)> = found
                .matches
                .iter()
                .map(|found| (listed[found.index], found.similar))
                .collect();
            self.grid(ui, view, &shown, &note);
        });
    }

    /// The cards, in as many columns as the room allows.
    fn grid(&mut self, ui: &mut Ui, view: &View, shown: &[(&Row, bool)], note: &str) {
        let area = ScrollArea::vertical().auto_shrink([false, false]);
        ui::region(ui, &t("apps.name"), |ui| {
            area.show(ui, |ui| {
                // Room at the end for the scroll bar, which would cover the cards' menus.
                let room = ui.available_width() - ui::size("space-3");
                let columns = (((room + GAP) / (CARD + GAP)) as usize).clamp(1, COLUMNS);
                let width = (room - GAP * (columns - 1) as f32) / columns as f32;
                ui.spacing_mut().item_spacing = vec2(GAP, GAP);
                for line in shown.chunks(columns) {
                    ui.horizontal_top(|ui| {
                        for (row, similar) in line {
                            let column = Layout::top_down(Align::Min);
                            ui.allocate_ui_with_layout(vec2(width, 0.0), column, |ui| {
                                ui.set_width(width);
                                self.card(ui, row, similar.then_some(note), view);
                            });
                        }
                    });
                }
                ui.add_space(ui::size("space-2"));
            });
        });
    }

    /// A short label over the section's name, the search and the button that installs every
    /// update.
    fn heading(&mut self, ui: &mut Ui, view: &View) {
        let muted = ui::color(ui, "text-muted");
        ui.horizontal(|ui| {
            let (line, _) = ui.allocate_exact_size(vec2(20.0, 2.0), Sense::hover());
            paint::rule(ui, line);
            let label = RichText::new(t("apps.name").to_uppercase())
                .font(FontId::monospace(ui::size("font-size-xs")))
                .extra_letter_spacing(1.6)
                .color(muted);
            ui.label(label);
        });
        ui.horizontal(|ui| {
            let name = RichText::new(t(self.section.key())).strong().size(30.0);
            ui.label(name);
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                let updates = view
                    .rows
                    .iter()
                    .any(|row| row.standing == Standing::Outdated);
                if updates && ui::primary_button(ui, &t("action.update-all")).clicked() {
                    self.update_all(view);
                }
            });
        });
        ui.add_space(ui::size("space-3"));
        // The ring is painted under the field, once the field has said where it is.
        let under = [(); 2].map(|()| ui.painter().add(Shape::Noop));
        let (name, hint) = (t("search.name"), t("search.hint"));
        let width = (ui.available_width() - ui::size("space-3")).min(SEARCH);
        let field = ui::TextField::new(&name, &mut self.search);
        let field = field.width(width).hint(&hint).show(ui);
        let ring = paint::ring(ui, field.rect, ui::size("radius"), field.has_focus());
        for (slot, shape) in under.into_iter().zip(ring) {
            ui.painter().set(slot, shape);
        }
        if std::mem::take(&mut self.focus_search) {
            field.request_focus();
        }
        ui.add_space(ui::size("space-5"));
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

    /// An app's card: its tile and name with its menu, what it is for, where it stands and what
    /// can be done to it. The card is lit in the colour of the app's tile under the pointer.
    fn card(&mut self, ui: &mut Ui, row: &Row, note: Option<&str>, view: &View) {
        ui::group(ui, &row.name, |ui| {
            let under = ui.painter().add(Shape::Noop);
            let inside = Frame::new().inner_margin(Margin::same(GAP as i8));
            let shown = inside.show(ui, |ui| {
                ui.set_width(ui.available_width());
                ui.spacing_mut().item_spacing.y = ui::size("space-2");
                ui.horizontal(|ui| {
                    tile::show(ui, &row.name, &row.project, TILE);
                    ui.add_space(ui::size("space-1"));
                    // The menu is placed first, from the end, so the name gets the room left.
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        self.more(ui, row);
                        ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                            let name = RichText::new(&row.name).strong();
                            ui.add(Label::new(name.size(ui::size("font-size-lg"))).truncate());
                        });
                    });
                });
                texts(ui, row, note);
                ui.horizontal(|ui| {
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        self.actions(ui, row, view);
                        ui.with_layout(Layout::left_to_right(Align::Center), |ui| {
                            let muted = ui::color(ui, "text-muted");
                            let facts = RichText::new(facts(row)).small().color(muted);
                            ui.add(Label::new(facts).truncate());
                        });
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
                if let Some(notice) = view.notices.get(&row.id) {
                    let name = t_with("row.notice", &[("name", &row.name)]);
                    ui::notice(ui, ui::Notice::Warning, &name, notice);
                }
            });
            let rect = shown.response.rect;
            let [_, _, hue] = tile::palette(&row.project);
            let (fill, edge) = if ui.rect_contains_pointer(rect) {
                ("surface-raised", hue)
            } else {
                ("surface", ui::color(ui, "border"))
            };
            let card = RectShape::new(
                rect,
                RADIUS,
                ui::color(ui, fill),
                Stroke::new(1.0, edge),
                StrokeKind::Inside,
            );
            ui.painter().set(under, card);
        });
    }

    /// What can be done to the app now, from the end of its card.
    fn actions(&mut self, ui: &mut Ui, row: &Row, view: &View) {
        let id = row.id.clone();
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
            // A browser app opens in the browser, and can be installed as a desktop app beside.
            Standing::Browser if row.installable() => ("action.open", Some("action.install")),
            Standing::Browser | Standing::Installed | Standing::Withdrawn => ("action.open", None),
            Standing::Available => ("action.install", None),
            Standing::Outdated => ("action.update", Some("action.open")),
            Standing::Elsewhere => ("action.page", None),
        };
        // Installing and updating are what the card is for; opening is the quiet action.
        let fetches = matches!(row.standing, Standing::Available | Standing::Outdated);
        let pressed = if fetches {
            ui::primary_button(ui, &t(first)).clicked()
        } else {
            ui::button(ui, &t(first)).clicked()
        };
        if pressed {
            match row.standing {
                Standing::Available | Standing::Outdated => {
                    self.work(move |session| drop(session.install(&id)));
                }
                Standing::Elsewhere => self.work(move |session| drop(session.open_page(&id))),
                _ => self.work(move |session| drop(session.start(&id))),
            }
        } else if second.is_some_and(|second| ui::button(ui, &t(second)).clicked()) {
            let id = row.id.clone();
            if row.standing == Standing::Browser {
                self.work(move |session| drop(session.install(&id)));
            } else {
                self.work(move |session| drop(session.start(&id)));
            }
        }
    }

    /// The card's menu of further actions.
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
                let listed = row.browser && row.listed.is_some();
                if listed && ui::menu_item(ui, &t("action.browser"), None).clicked() {
                    let id = row.id.clone();
                    self.work(move |session| drop(session.open_in_browser(&id)));
                }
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

    /// The Openware app's own update, above the apps while there is one.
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

/// Why a search lists the app, when its own text does not say, and what the app is for, on two
/// lines at most. Every card keeps the room of the two lines, so the cards of a row line up.
fn texts(ui: &mut Ui, row: &Row, note: Option<&str>) {
    let [muted, accent] = ["text-muted", "accent"].map(|token| ui::color(ui, token));
    if let Some(note) = note {
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = ui::size("space-1");
            // The icon is painted, so the accessibility interface reads the text alone.
            let (mark, _) = ui.allocate_exact_size(vec2(14.0, 14.0), Sense::hover());
            let (icon, font) = (icons::SPARKLES, FontId::proportional(13.0));
            ui.painter()
                .text(mark.center(), Align2::CENTER_CENTER, icon, font, accent);
            ui.add(Label::new(RichText::new(note).small().color(accent)).truncate());
        });
    }
    let font = FontId::proportional(ui::size("font-size-md"));
    let lines = 2.0 * ui.fonts_mut(|fonts| fonts.row_height(&font));
    let room = vec2(ui.available_width(), lines);
    ui.allocate_ui_with_layout(room, Layout::top_down(Align::Min), |ui| {
        ui.set_min_size(room);
        let mut job = LayoutJob::simple(row.description.clone(), font, muted, room.x);
        job.wrap.max_rows = 2;
        ui.label(job);
    });
}
