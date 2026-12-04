//! The parts a window is laid out with: tabs, named groups, status text, notices, the empty
//! state, progress and tables.

use super::button::focus_ring;
use super::theme::{color, size};
use egui::accesskit::Role;
use egui::{
    Align, Button, Color32, CornerRadius, Frame, Grid, Layout, Margin, ProgressBar, Response,
    RichText, ScrollArea, Stroke, TextWrapMode, Ui, UiBuilder, vec2,
};

/// A row of tabs named `name`, the one at `chosen` marked. Returns the index of the tab the
/// person chooses. Show the chosen tab's contents in a [`tab_panel`].
pub fn tabs(ui: &mut Ui, name: &str, names: &[&str], chosen: usize) -> Option<usize> {
    let builder = UiBuilder::new()
        .accessibility_role(Role::TabList)
        .accessibility_label(name);
    let row = ui.scope_builder(builder, |ui| {
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = size("space-1");
            let tab = |(index, name)| tab(ui, name, index == chosen).clicked().then_some(index);
            let picked: Vec<_> = names.iter().copied().enumerate().filter_map(tab).collect();
            picked.first().copied()
        })
    });
    row.inner.inner
}

fn tab(ui: &mut Ui, name: &str, chosen: bool) -> Response {
    let ink = color(ui, if chosen { "accent" } else { "text-muted" });
    let button = Button::new(RichText::new(name).color(ink))
        .wrap_mode(TextWrapMode::Extend)
        .fill(Color32::TRANSPARENT)
        .stroke(Stroke::NONE)
        .corner_radius(CornerRadius::same(size("radius-small") as u8));
    let response = ui.add(button);
    if chosen {
        let rect = response.rect;
        let line = egui::Rect::from_min_max(rect.left_bottom() - vec2(0.0, 2.0), rect.max);
        ui.painter().rect_filled(line, 1.0, ink);
    }
    focus_ring(ui, &response, size("radius-small"));
    ui.ctx().accesskit_node_builder(response.id, |node| {
        node.set_role(Role::Tab);
        node.set_label(name);
        node.set_selected(chosen);
    });
    response
}

/// A list named `name` that the person chooses one row of, such as the steps of a history, with
/// the row at `chosen` marked. Returns the index of the row the person chooses. It scrolls when
/// its rows need more than ten rows of room.
pub fn list(ui: &mut Ui, name: &str, rows: &[&str], chosen: Option<usize>) -> Option<usize> {
    let builder = UiBuilder::new()
        .accessibility_role(Role::ListBox)
        .accessibility_label(name);
    // Up to ten rows show at once, however little room the place around the list leaves it.
    let height = size("control-height") * rows.len().clamp(1, 10) as f32;
    let area = ScrollArea::vertical()
        .id_salt(name)
        .max_height(height)
        .min_scrolled_height(height);
    let shown = ui.scope_builder(builder, |ui| {
        area.show(ui, |ui| {
            ui.spacing_mut().item_spacing.y = 0.0;
            // Each row is as wide as the list, with its name at the start.
            let column = Layout::top_down_justified(Align::LEFT);
            let picked = ui.with_layout(column, |ui| {
                let row = |(index, row)| {
                    let picked = list_row(ui, row, chosen == Some(index)).clicked();
                    picked.then_some(index)
                };
                let picked: Vec<_> = rows.iter().copied().enumerate().filter_map(row).collect();
                picked.first().copied()
            });
            picked.inner
        })
    });
    shown.inner.inner
}

fn list_row(ui: &mut Ui, name: &str, chosen: bool) -> Response {
    let (fill, ink) = match chosen {
        true => (color(ui, "accent-subtle"), color(ui, "accent")),
        false => (Color32::TRANSPARENT, color(ui, "text")),
    };
    let button = Button::new(RichText::new(name).color(ink))
        .wrap_mode(TextWrapMode::Truncate)
        .fill(fill)
        .stroke(Stroke::NONE)
        .corner_radius(CornerRadius::same(size("radius-small") as u8))
        .min_size(vec2(0.0, size("control-height")));
    let response = ui.add(button);
    focus_ring(ui, &response, size("radius-small"));
    ui.ctx().accesskit_node_builder(response.id, |node| {
        node.set_role(Role::ListBoxOption);
        node.set_label(name);
        node.set_selected(chosen);
    });
    response
}

/// The contents of the chosen tab, named as its tab is.
pub fn tab_panel<R>(ui: &mut Ui, name: &str, add: impl FnOnce(&mut Ui) -> R) -> R {
    named(ui, Role::TabPanel, name, add)
}

/// A named group of controls that belong together, such as a track or a clip.
pub fn group<R>(ui: &mut Ui, name: &str, add: impl FnOnce(&mut Ui) -> R) -> R {
    named(ui, Role::Group, name, add)
}

/// A named part of the window, such as the workspace or a side panel.
pub fn region<R>(ui: &mut Ui, name: &str, add: impl FnOnce(&mut Ui) -> R) -> R {
    named(ui, Role::Region, name, add)
}

fn named<R>(ui: &mut Ui, role: Role, name: &str, add: impl FnOnce(&mut Ui) -> R) -> R {
    let builder = UiBuilder::new()
        .accessibility_role(role)
        .accessibility_label(name);
    ui.scope_builder(builder, add).inner
}

/// Text that reports what the tool is doing, such as Playing, as in a status bar. The
/// accessibility interface finds it by `name` and reads `text` as its description.
pub fn status(ui: &mut Ui, name: &str, text: &str) -> Response {
    let ink = color(ui, "text-muted");
    let response = ui.label(RichText::new(text).small().color(ink));
    described(ui, &response, Role::Status, (name, text));
    response
}

/// What a notice tells the person, which decides its colours.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Notice {
    Info,
    Success,
    Warning,
    /// Something went wrong. The accessibility interface announces it as an alert.
    Danger,
}

/// A coloured box with a message for the person, such as why an import failed. The
/// accessibility interface finds it by `name` and reads `text` as its description.
pub fn notice(ui: &mut Ui, kind: Notice, name: &str, text: &str) -> Response {
    let (ink, fill, role) = match kind {
        Notice::Info => ("info", "info-subtle", Role::Status),
        Notice::Success => ("success", "success-subtle", Role::Status),
        Notice::Warning => ("warning", "warning-subtle", Role::Alert),
        Notice::Danger => ("danger", "danger-subtle", Role::Alert),
    };
    let frame = Frame::new()
        .fill(color(ui, fill))
        .corner_radius(CornerRadius::same(size("radius") as u8))
        .inner_margin(Margin::symmetric(
            size("space-3") as i8,
            size("space-2") as i8,
        ));
    let ink = color(ui, ink);
    let shown = frame.show(ui, |ui| ui.label(RichText::new(text).color(ink)));
    described(ui, &shown.inner, role, (name, text));
    shown.response
}

fn described(ui: &Ui, response: &Response, role: Role, (name, text): (&str, &str)) {
    ui.ctx().accesskit_node_builder(response.id, |node| {
        node.set_role(role);
        node.set_label(name);
        node.set_description(text);
    });
}

/// What a part of the window shows while it has nothing in it: an icon of
/// `openware_native::icons`, a title and a line that says what to do, centred in the room there is.
pub fn empty_state(ui: &mut Ui, icon: char, title: &str, hint: &str) {
    let (muted, text) = (color(ui, "text-muted"), color(ui, "text"));
    ui.vertical_centered(|ui| {
        ui.add_space((ui.available_height() / 2.0 - 60.0).max(size("space-10")));
        ui.label(RichText::new(icon.to_string()).size(40.0).color(muted));
        ui.add_space(size("space-2"));
        ui.label(RichText::new(title).size(size("font-size-lg")).color(text));
        ui.label(RichText::new(hint).color(muted));
        ui.add_space(size("space-10"));
    });
}

/// A thin bar named `name` for slow work: `done` is the part finished, from 0 to 1, or None
/// while that is not known, when the bar keeps moving.
pub fn progress(ui: &mut Ui, name: &str, done: Option<f32>) -> Response {
    let bar = ProgressBar::new(done.unwrap_or(1.0))
        .desired_height(size("space-1"))
        .fill(color(ui, "accent-fill"))
        .animate(done.is_none());
    let response = ui.add(bar);
    ui.ctx().accesskit_node_builder(response.id, |node| {
        node.set_label(name);
        match done {
            Some(done) => node.set_numeric_value(f64::from(done)),
            None => node.clear_numeric_value(),
        }
    });
    response
}

/// A table named `name`, which tells it from the window's other tables, with a row of column
/// `headers`. `add` puts in the cells, row by row, ending each row with `ui.end_row()`.
pub fn table<R>(ui: &mut Ui, name: &str, headers: &[&str], add: impl FnOnce(&mut Ui) -> R) -> R {
    let grid = Grid::new(("table", name))
        .num_columns(headers.len())
        .striped(true)
        .spacing(vec2(size("space-4"), size("space-2")));
    let muted = color(ui, "text-muted");
    let shown = grid.show(ui, |ui| {
        for header in headers {
            ui.label(RichText::new(*header).small().strong().color(muted));
        }
        ui.end_row();
        add(ui)
    });
    shown.inner
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::icons;
    use crate::ui::testing::{Window, find};
    use egui::accesskit::Action;

    #[test]
    fn a_list_is_a_listbox_whose_rows_are_options_that_a_click_chooses() {
        let window = Window::new();
        let mut chosen = Some(0);
        let mut show = |ui: &mut Ui| {
            let steps = ["Import tone.wav", "Fade in", "Normalize"];
            if let Some(picked) = list(ui, "Manage history", &steps, chosen) {
                chosen = Some(picked);
            }
        };
        let seen = window.show(&mut show);
        find(&seen, Role::ListBox, "Manage history");
        find(&seen, Role::ListBoxOption, "Fade in");
        window.act(Action::Click, (Role::ListBoxOption, "Normalize"), &mut show);
        assert_eq!(chosen, Some(2));
    }

    #[test]
    fn tabs_are_found_by_name_and_choosing_one_gives_its_index() {
        let window = Window::new();
        let mut chosen = 0;
        let mut show = |ui: &mut Ui| {
            let names = ["Spectrum", "Loudness"];
            if let Some(picked) = tabs(ui, "Analysis", &names, chosen) {
                chosen = picked;
            }
            tab_panel(ui, names[chosen], |ui| ui.label("Contents"));
        };
        let seen = window.show(&mut show);
        find(&seen, Role::TabList, "Analysis");
        find(&seen, Role::TabPanel, "Spectrum");
        let seen = window.act(Action::Click, (Role::Tab, "Loudness"), &mut show);
        find(&seen, Role::TabPanel, "Loudness");
    }

    #[test]
    fn status_and_notices_keep_their_name_and_carry_their_text_as_description() {
        let window = Window::new();
        let seen = window.show(|ui| {
            status(ui, "Status", "Playing");
            notice(
                ui,
                Notice::Danger,
                "Import failed",
                "The file is not audio.",
            );
            notice(ui, Notice::Success, "Exported", "Saved song.wav.");
        });
        assert_eq!(find(&seen, Role::Status, "Status").description, "Playing");
        let alert = find(&seen, Role::Alert, "Import failed");
        assert_eq!(alert.description, "The file is not audio.");
        assert_eq!(
            find(&seen, Role::Status, "Exported").description,
            "Saved song.wav."
        );
    }

    #[test]
    fn groups_regions_progress_and_tables_are_found_by_name() {
        let window = Window::new();
        let seen = window.show(|ui| {
            region(ui, "Tracks", |ui| {
                group(ui, "Track 1", |ui| ui.label("Guitar"));
            });
            progress(ui, "Download", Some(0.25));
            table(ui, "Clips", &["Name", "Length"], |ui| {
                ui.label("Intro");
                ui.label("0:12");
                ui.end_row();
            });
            empty_state(ui, icons::INBOX, "No tracks", "Import audio to begin.");
        });
        find(&seen, Role::Region, "Tracks");
        find(&seen, Role::Group, "Track 1");
        assert_eq!(
            find(&seen, Role::ProgressIndicator, "Download").value,
            Some(0.25)
        );
    }
}
