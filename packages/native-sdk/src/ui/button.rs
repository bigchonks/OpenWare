//! Buttons: Openware's pill buttons and its square icon buttons.

use super::theme::{color, size};
use egui::{
    Button, Color32, CornerRadius, KeyboardShortcut, Response, RichText, Stroke, StrokeKind,
    TextWrapMode, Ui, vec2,
};

/// What a button is for, which decides its colours.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Tone {
    Neutral,
    Primary,
    Danger,
    /// No fill until the pointer is over it: an icon button, a menu item.
    Quiet,
    /// A toggle button while it is on.
    Pressed,
}

/// A plain button held down: the stylesheet's surface-active with a tenth of the text colour.
const HELD: &str = "surface-active + text";

impl Tone {
    /// The fill at rest, under the pointer and while held down, and the text colour.
    fn tokens(self) -> ([&'static str; 3], &'static str) {
        match self {
            Tone::Neutral => (["surface-hover", "surface-active", HELD], "text"),
            Tone::Primary => (
                ["accent-fill", "accent-fill-hover", "accent-fill-active"],
                "accent-fill-text",
            ),
            Tone::Danger => (
                ["danger-fill", "danger-fill-hover", "danger-fill-active"],
                "danger-fill-text",
            ),
            Tone::Quiet => (["", "surface-hover", "surface-active"], "text"),
            Tone::Pressed => (["accent-subtle"; 3], "accent"),
        }
    }
}

/// A button for an ordinary action, such as Cancel or Browse.
pub fn button(ui: &mut Ui, name: &str) -> Response {
    text_button(ui, name, Tone::Neutral)
}

/// The button for the main action of a dialog or a panel, such as Apply or Export. One at most
/// in each.
pub fn primary_button(ui: &mut Ui, name: &str) -> Response {
    text_button(ui, name, Tone::Primary)
}

/// A button for an action that destroys something, such as Delete.
pub fn danger_button(ui: &mut Ui, name: &str) -> Response {
    text_button(ui, name, Tone::Danger)
}

/// A button that switches something on and off, such as Mute. It reads as pressed while `on`.
pub fn toggle_button(ui: &mut Ui, name: &str, on: bool) -> Response {
    let response = text_button(ui, name, [Tone::Neutral, Tone::Pressed][usize::from(on)]);
    pressed(ui, &response, on);
    response
}

/// A square button that shows an icon of `openware_native::icons`. Its accessible name is `name`
/// alone, and its tooltip is `name` with the shortcut, as `Play (Space)`.
pub fn icon_button(
    ui: &mut Ui,
    icon: char,
    name: &str,
    shortcut: Option<&KeyboardShortcut>,
) -> Response {
    square_button(
        ui,
        icon,
        (name, shortcut),
        Tone::Quiet,
        size("control-height"),
    )
}

/// An icon button three quarters the size, for a crowded place such as a track's panel or a
/// clip's title bar. A toolbar takes [`icon_button`]. Its tooltip is `name`.
pub fn small_icon_button(ui: &mut Ui, icon: char, name: &str) -> Response {
    let side = size("control-height-small");
    square_button(ui, icon, (name, None), Tone::Quiet, side)
}

/// An icon button that switches something on and off, such as Loop. It reads as pressed while
/// `on`.
pub fn toggle_icon_button(
    ui: &mut Ui,
    icon: char,
    name: &str,
    on: bool,
    shortcut: Option<&KeyboardShortcut>,
) -> Response {
    let tone = [Tone::Quiet, Tone::Pressed][usize::from(on)];
    let response = square_button(ui, icon, (name, shortcut), tone, size("control-height"));
    pressed(ui, &response, on);
    response
}

/// A [`small_icon_button`] that switches something on and off, such as a track's Mute. It reads
/// as pressed while `on`.
pub fn small_toggle_icon_button(ui: &mut Ui, icon: char, name: &str, on: bool) -> Response {
    let tone = [Tone::Quiet, Tone::Pressed][usize::from(on)];
    let side = size("control-height-small");
    let response = square_button(ui, icon, (name, None), tone, side);
    pressed(ui, &response, on);
    response
}

fn text_button(ui: &mut Ui, name: &str, tone: Tone) -> Response {
    let (fill, ink) = colors(ui, tone);
    let text = RichText::new(name).color(ink);
    let padding = vec2(size("space-4"), size("space-1"));
    let before = std::mem::replace(&mut ui.spacing_mut().button_padding, padding);
    // A button is as wide as its name, which is never broken or shortened.
    let button = Button::new(text)
        .wrap_mode(TextWrapMode::Extend)
        .fill(fill)
        .stroke(Stroke::NONE)
        .corner_radius(CornerRadius::same(size("control-height") as u8 / 2));
    let response = ui.add(button);
    ui.spacing_mut().button_padding = before;
    focus_ring(ui, &response, size("control-height") / 2.0);
    response
}

fn square_button(
    ui: &mut Ui,
    icon: char,
    (name, shortcut): (&str, Option<&KeyboardShortcut>),
    tone: Tone,
    side: f32,
) -> Response {
    let (fill, ink) = colors(ui, tone);
    // The icon fills five eighths of the button: 20 pixels of 32, 15 of 24.
    let text = RichText::new(icon.to_string())
        .size(side * 0.625)
        .color(ink);
    let before = ui.spacing().clone();
    ui.spacing_mut().button_padding = vec2(0.0, 0.0);
    ui.spacing_mut().interact_size = vec2(side, side);
    let button = Button::new(text)
        .fill(fill)
        .stroke(Stroke::NONE)
        .corner_radius(CornerRadius::same(size("radius") as u8))
        .min_size(vec2(side, side));
    let response = ui.add(button);
    *ui.spacing_mut() = before;
    focus_ring(ui, &response, size("radius"));
    ui.ctx()
        .accesskit_node_builder(response.id, |node| node.set_label(name));
    let keys = shortcut.map(|keys| ui.ctx().format_shortcut(keys));
    response.on_hover_text(match keys {
        Some(keys) => format!("{name} ({keys})"),
        None => name.to_owned(),
    })
}

/// The fill and the text colour of the button about to be added, from how the pointer met it in
/// the last frame.
fn colors(ui: &Ui, tone: Tone) -> (Color32, Color32) {
    let ([rest, hover, held], ink) = tone.tokens();
    let last = ui.ctx().read_response(ui.next_auto_id());
    let token = match last {
        _ if !ui.is_enabled() => rest,
        Some(last) if last.is_pointer_button_down_on() => held,
        Some(last) if last.hovered() => hover,
        _ => rest,
    };
    let fill = match token {
        "" => Color32::TRANSPARENT,
        HELD => color(ui, "surface-active").lerp_to_gamma(color(ui, "text"), 0.1),
        token => color(ui, token),
    };
    (fill, color(ui, ink))
}

/// Openware's focus outline around a control that has the keyboard focus: 2 pixels wide, 2
/// pixels out.
pub(super) fn focus_ring(ui: &Ui, response: &Response, radius: f32) {
    if response.has_focus() {
        let stroke = Stroke::new(2.0, color(ui, "focus"));
        let rect = response.rect.expand(2.0);
        ui.painter()
            .rect_stroke(rect, radius + 2.0, stroke, StrokeKind::Outside);
    }
}

fn pressed(ui: &Ui, response: &Response, on: bool) {
    use egui::accesskit::Toggled;
    let toggled = [Toggled::False, Toggled::True][usize::from(on)];
    ui.ctx()
        .accesskit_node_builder(response.id, |node| node.set_toggled(toggled));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::icons;
    use crate::ui::testing::{Window, find};
    use egui::accesskit::{Action, Role};
    use egui::{Key, Modifiers};

    #[test]
    fn buttons_are_found_by_role_and_name_and_answer_to_a_click() {
        let window = Window::new();
        let mut clicks = 0;
        let seen = window.act(Action::Click, (Role::Button, "Export"), |ui| {
            clicks += usize::from(primary_button(ui, "Export").clicked());
            button(ui, "Cancel");
            danger_button(ui, "Delete");
        });
        assert_eq!(clicks, 1);
        for name in ["Export", "Cancel", "Delete"] {
            find(&seen, Role::Button, name);
        }
    }

    #[test]
    fn a_small_icon_button_is_named_and_three_quarters_the_size() {
        let window = Window::new();
        let mut sides = Vec::new();
        let seen = window.show(|ui| {
            let usual = icon_button(ui, icons::PLAY, "Play", None).rect.size();
            let small = small_icon_button(ui, icons::X, "Delete track").rect.size();
            sides = vec![usual, small];
        });
        find(&seen, Role::Button, "Delete track");
        assert_eq!(sides, [vec2(32.0, 32.0), vec2(24.0, 24.0)]);
    }

    #[test]
    fn a_button_is_as_wide_as_its_name_however_little_room_it_is_given() {
        let window = Window::new();
        let mut widths = Vec::new();
        window.show(|ui| {
            ui.set_max_width(30.0);
            widths.push(button(ui, "Collapse").rect.width());
            widths.push(button(ui, "Collapse all tracks").rect.width());
        });
        let [short, long] = [widths[widths.len() - 2], widths[widths.len() - 1]];
        assert!(short > 60.0 && long > short + 40.0, "{short} {long}");
    }

    #[test]
    fn a_toggle_button_reads_as_pressed_while_it_is_on() {
        let window = Window::new();
        let seen = window.show(|ui| {
            toggle_button(ui, "Mute", true);
            toggle_button(ui, "Solo", false);
            toggle_icon_button(ui, icons::REPEAT, "Loop", true, None);
        });
        assert_eq!(find(&seen, Role::Button, "Mute").pressed, Some(true));
        assert_eq!(find(&seen, Role::Button, "Solo").pressed, Some(false));
        assert_eq!(find(&seen, Role::Button, "Loop").pressed, Some(true));
    }

    #[test]
    fn a_small_toggle_icon_button_is_small_and_reads_as_pressed_while_it_is_on() {
        let window = Window::new();
        let mut sides = Vec::new();
        let seen = window.show(|ui| {
            let muted = small_toggle_icon_button(ui, icons::VOLUME_X, "Mute", true);
            let solo = small_toggle_icon_button(ui, icons::HEADPHONES, "Solo", false);
            sides = vec![muted.rect.size(), solo.rect.size()];
        });
        assert_eq!(sides, [vec2(24.0, 24.0); 2]);
        assert_eq!(find(&seen, Role::Button, "Mute").pressed, Some(true));
        assert_eq!(find(&seen, Role::Button, "Solo").pressed, Some(false));
    }

    #[test]
    fn an_icon_button_is_square_and_named_by_its_action_alone() {
        let window = Window::new();
        let keys = KeyboardShortcut::new(Modifiers::NONE, Key::Space);
        let mut sizes = Vec::new();
        let seen = window.show(|ui| {
            sizes.push(
                icon_button(ui, icons::PLAY, "Play", Some(&keys))
                    .rect
                    .size(),
            );
        });
        assert_eq!(sizes[0], vec2(32.0, 32.0));
        find(&seen, Role::Button, "Play");
    }
}
