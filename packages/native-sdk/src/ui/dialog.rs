//! Dialogs: a modal box over the window, named for the accessibility interface by its heading.

use super::button::{button, primary_button};
use super::theme::{color, size};
use egui::accesskit::Role;
use egui::{
    Align, Align2, Context, CornerRadius, Frame, Id, Key, Layout, Margin, Modal, Modifiers, Stroke,
    Ui, Window, vec2,
};

/// What a dialog gave in one frame.
pub struct Shown<R> {
    /// What the contents returned.
    pub inner: R,
    /// The person dismissed the dialog with Escape or a click outside it: close it as Cancel
    /// does.
    pub dismissed: bool,
}

/// Shows a dialog named `name` over the window, with `name` as its heading and the contents
/// `add` puts under it. Call it each frame while the dialog is open. End the contents with
/// [`dialog_buttons`].
pub fn dialog<R>(context: &Context, name: &str, add: impl FnOnce(&mut Ui) -> R) -> Shown<R> {
    show(context, (name, None), |ui| {
        ui.heading(name);
        ui.add_space(size("space-2"));
        add(ui)
    })
}

/// A dialog that only tells the person something, such as an error, with an OK button. True
/// when the person closes it. The accessibility interface reads `text` as its description.
pub fn message_dialog(context: &Context, name: &str, text: &str) -> bool {
    let shown = show(context, (name, Some(text)), |ui| {
        ui.heading(name);
        ui.add_space(size("space-2"));
        ui.label(text);
        ui.add_space(size("space-4"));
        let room = vec2(ui.min_rect().width(), size("control-height"));
        let row = Layout::right_to_left(Align::Center);
        ui.allocate_ui_with_layout(room, row, |ui| {
            primary_button(ui, &crate::text::t("openware.ok")).clicked()
        })
        .inner
    });
    shown.inner || shown.dismissed
}

/// Which button of [`dialog_buttons`] the person pressed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Choice {
    /// The dialog's main button.
    Apply,
    Cancel,
}

/// The row of buttons that ends a dialog: Cancel and, last, the main button named `apply`, such
/// as Export. `enabled` says whether the main button can be pressed now.
pub fn dialog_buttons(ui: &mut Ui, apply: &str, enabled: bool) -> Option<Choice> {
    ui.add_space(size("space-4"));
    // The row is as wide as the contents above it, so the buttons do not widen the dialog.
    let room = vec2(ui.min_rect().width(), size("control-height"));
    let row = Layout::right_to_left(Align::Center);
    let pressed = ui.allocate_ui_with_layout(room, row, |ui| {
        let applied = ui
            .add_enabled_ui(enabled, |ui| primary_button(ui, apply).clicked())
            .inner;
        let cancelled = button(ui, &crate::text::t("openware.cancel")).clicked();
        (applied, cancelled)
    });
    match pressed.inner {
        (true, _) => Some(Choice::Apply),
        (_, true) => Some(Choice::Cancel),
        _ => None,
    }
}

fn show<R>(
    context: &Context,
    (name, description): (&str, Option<&str>),
    add: impl FnOnce(&mut Ui) -> R,
) -> Shown<R> {
    let id = Id::unique(("dialog", name));
    let dark = context.style_of(context.theme()).visuals.dark_mode;
    let modal = Modal::new(id)
        .frame(raised(context, size("space-6")))
        .backdrop_color(super::theme::color_of(dark, "overlay"))
        .show(context, |ui| {
            ui.set_min_width(320.0);
            add(ui)
        });
    context.accesskit_node_builder(id, |node| {
        node.set_role(Role::Dialog);
        node.set_label(name);
        if let Some(description) = description {
            node.set_description(description);
        }
    });
    Shown {
        dismissed: modal.should_close(),
        inner: modal.inner,
    }
}

/// The box of a dialog or a floating window: raised, edged and shadowed, with `margin` inside.
fn raised(context: &Context, margin: f32) -> Frame {
    let style = context.style_of(context.theme());
    let color = |token| super::theme::color_of(style.visuals.dark_mode, token);
    Frame::new()
        .fill(color("surface-raised"))
        .stroke(Stroke::new(1.0, color("border")))
        .corner_radius(CornerRadius::same(size("radius-large") as u8))
        .inner_margin(Margin::same(margin as i8))
        .shadow(style.visuals.window_shadow)
}

/// A window named `name` that floats over the main window and stays open while the person works
/// in the main window, such as a mixer or a history. Call it each frame; it shows while `open`,
/// with `name` in its title bar. Its close button, and Escape while the focus is inside it,
/// clear `open`. Returns what the contents gave while it shows.
///
/// The accessibility interface finds it as a dialog named `name`. Something that has to be
/// answered before the person goes on is a [`dialog`] instead.
pub fn window<R>(
    context: &Context,
    name: &str,
    open: &mut bool,
    add: impl FnOnce(&mut Ui) -> R,
) -> Option<R> {
    // A closed window is gone at once, from the screen and from the accessibility interface.
    if !*open {
        return None;
    }
    let id = Id::unique(("window", name));
    let window = Window::new(name)
        .id(id)
        .open(open)
        .collapsible(false)
        // It opens in the middle of the main window, clear of the menu bar and the toolbars.
        .pivot(Align2::CENTER_CENTER)
        .default_pos(context.content_rect().center())
        .frame(raised(context, size("space-4")));
    let shown = window.show(context, add)?;
    context.accesskit_node_builder(id, |node| {
        node.set_role(Role::Dialog);
        node.set_label(name);
    });
    // egui takes the focus away on Escape before the frame is drawn, so where the focus was is
    // remembered from the frame before.
    let layer = shown.response.layer_id;
    let inside = context
        .memory(|memory| memory.focused())
        .and_then(|focused| context.read_response(focused))
        .is_some_and(|focused| focused.layer_id == layer);
    let was_inside = context.data_mut(|data| {
        let kept = data.get_temp_mut_or(id.with("focus"), false);
        std::mem::replace(kept, inside)
    });
    if was_inside && context.input_mut(|input| input.consume_key(Modifiers::NONE, Key::Escape)) {
        *open = false;
    }
    shown.inner
}

/// A line of quieter text under a heading or beside a control, such as a hint.
pub fn hint(ui: &mut Ui, text: &str) {
    let ink = color(ui, "text-muted");
    ui.label(egui::RichText::new(text).small().color(ink));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ui::testing::{Window, find};
    use egui::Key;
    use egui::accesskit::Action;
    use std::cell::Cell;

    #[test]
    fn a_dialog_is_named_by_its_heading_and_ends_with_its_buttons() {
        let window = Window::new();
        let mut chosen = None;
        let mut show = |ui: &mut Ui| {
            let shown = dialog(ui.ctx(), "Export Audio", |ui| {
                ui.label("Format");
                dialog_buttons(ui, "Export", true)
            });
            chosen = chosen.or(shown.inner);
        };
        let seen = window.show(&mut show);
        find(&seen, Role::Dialog, "Export Audio");
        find(&seen, Role::Button, "Cancel");
        window.act(Action::Click, (Role::Button, "Export"), &mut show);
        assert_eq!(chosen, Some(Choice::Apply));
    }

    #[test]
    fn escape_dismisses_a_dialog_and_a_disabled_main_button_cannot_be_pressed() {
        let window = Window::new();
        let (dismissed, chosen) = (Cell::new(false), Cell::new(None));
        let mut show = |ui: &mut Ui| {
            let shown = dialog(ui.ctx(), "Export Audio", |ui| {
                dialog_buttons(ui, "Export", false)
            });
            dismissed.set(dismissed.get() || shown.dismissed);
            chosen.set(chosen.get().or(shown.inner));
        };
        window.act(Action::Click, (Role::Button, "Export"), &mut show);
        assert_eq!(chosen.get(), None);
        window.press(Key::Escape, &mut show);
        assert!(dismissed.get());
    }

    #[test]
    fn a_message_dialog_carries_its_text_as_its_description() {
        let window = Window::new();
        let mut closed = false;
        let mut show = |ui: &mut Ui| {
            closed |= message_dialog(ui.ctx(), "Import failed", "The file is not audio.");
        };
        let seen = window.show(&mut show);
        let message = find(&seen, Role::Dialog, "Import failed");
        assert_eq!(message.description, "The file is not audio.");
        window.act(Action::Click, (Role::Button, "OK"), &mut show);
        assert!(closed);
    }

    #[test]
    fn a_floating_window_is_a_named_dialog_that_escape_inside_it_closes() {
        let window = Window::new();
        let open = Cell::new(true);
        let mut show = |ui: &mut Ui| {
            let mut still = open.get();
            super::window(ui.ctx(), "Mixer", &mut still, |ui| {
                crate::ui::button(ui, "Reset");
            });
            open.set(still);
        };
        let seen = window.show(&mut show);
        find(&seen, Role::Dialog, "Mixer");
        window.press(Key::Escape, &mut show);
        assert!(open.get(), "Escape in the main window leaves it open");
        window.act(Action::Focus, (Role::Button, "Reset"), &mut show);
        window.press(Key::Escape, &mut show);
        assert!(!open.get());
        let seen = window.show(&mut show);
        assert!(seen.iter().all(|control| control.name != "Mixer"));
    }
}
