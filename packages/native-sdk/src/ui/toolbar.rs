//! Toolbars: named groups of controls in a bar that wraps when the window is narrow.

use egui::accesskit::Role;
use egui::{Ui, UiBuilder};

use super::theme::size;

/// The bar that holds the tool's toolbars, in rows. Add each with [`toolbar`]: one that does not
/// fit on the row moves to the next as a whole, so no control is ever outside the window.
pub fn toolbars<R>(ui: &mut Ui, add: impl FnOnce(&mut Ui) -> R) -> R {
    let bar = ui.horizontal_wrapped(|ui| {
        ui.spacing_mut().item_spacing = egui::vec2(size("space-2"), size("space-1"));
        ui.set_min_height(size("control-height-large"));
        add(ui)
    });
    bar.inner
}

/// A toolbar named `name`, as the spec names it, of the controls `add` puts in a row. After
/// another toolbar on the same row it starts with a dividing line.
pub fn toolbar<R>(ui: &mut Ui, name: &str, add: impl FnOnce(&mut Ui) -> R) -> R {
    // Its width in the last frame says whether it still fits on this row.
    let width_id = ui.scope_id().with(("toolbar", name));
    let width = ui
        .data(|data| data.get_temp::<f32>(width_id))
        .unwrap_or_default();
    let first = ui.cursor().left() <= ui.max_rect().left();
    let divider = ui.spacing().item_spacing.x + 1.0;
    if !first && ui.cursor().left() + divider + width > ui.max_rect().right() {
        ui.end_row();
    } else if !first {
        ui.separator();
    }
    let builder = UiBuilder::new()
        .accessibility_role(Role::Toolbar)
        .accessibility_label(name);
    let bar = ui.scope_builder(builder, |ui| {
        ui.horizontal(|ui| {
            ui.spacing_mut().item_spacing.x = size("space-1");
            add(ui)
        })
    });
    let width = bar.response.rect.width();
    ui.data_mut(|data| data.insert_temp(width_id, width));
    bar.inner.inner
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::icons;
    use crate::ui::button::icon_button;
    use crate::ui::testing::{Window, find};

    /// Three toolbars of four icon buttons in a bar `width` wide; the top of each button goes to
    /// `rows` and the right edge of the one furthest right is returned.
    fn bars(ui: &mut Ui, width: f32, rows: &mut Vec<f32>) -> f32 {
        let mut right: f32 = 0.0;
        ui.set_max_width(width);
        toolbars(ui, |ui| {
            for name in ["Transport", "Edit", "Tools"] {
                toolbar(ui, name, |ui| {
                    for icon in [icons::PLAY, icons::PAUSE, icons::SQUARE, icons::REPEAT] {
                        let button = icon_button(ui, icon, &format!("{name} {icon}"), None);
                        right = right.max(button.rect.right());
                        rows.push(button.rect.top());
                    }
                });
            }
        });
        right
    }

    #[test]
    fn toolbars_are_named_and_share_a_row_while_they_fit() {
        let window = Window::new();
        let mut rows = Vec::new();
        let seen = window.show(|ui| {
            rows.clear();
            bars(ui, 1000.0, &mut rows);
        });
        for name in ["Transport", "Edit", "Tools"] {
            find(&seen, Role::Toolbar, name);
        }
        assert!(rows.iter().all(|top| *top == rows[0]), "{rows:?}");
    }

    #[test]
    fn a_toolbar_that_does_not_fit_moves_to_the_next_row_as_a_whole() {
        let window = Window::new();
        let mut rows = Vec::new();
        let mut right = 0.0;
        for _ in 0..3 {
            window.frame(Vec::new(), |ui| {
                rows.clear();
                right = bars(ui, 330.0, &mut rows);
            });
        }
        assert!(right <= 330.5, "every control is inside the bar: {right}");
        let (first, second, third) = (&rows[0..4], &rows[4..8], &rows[8..12]);
        assert!(first.iter().all(|top| *top == first[0]));
        assert!(
            second.iter().all(|top| *top == first[0]),
            "Edit fits beside Transport"
        );
        assert!(
            third.iter().all(|top| *top > first[0]),
            "Tools starts a row: {rows:?}"
        );
    }
}
