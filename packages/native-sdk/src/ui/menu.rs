//! Menus: the menu bar, its menus and submenus, and their items.

use super::button::focus_ring;
use super::theme::size;
use crate::icons;
use egui::accesskit::{Role, Toggled};
use egui::containers::menu::{MenuBar, MenuButton, MenuConfig, SubMenuButton, menu_style};
use egui::{
    Button, Color32, CornerRadius, KeyboardShortcut, Response, RichText, Style, TextWrapMode, Ui,
    vec2,
};

/// egui's menu style, with the suite's room around an item's text.
fn style(style: &mut Style) {
    menu_style(style);
    style.spacing.button_padding = vec2(size("space-3"), size("space-1"));
    style.spacing.item_spacing.y = 0.0;
}

fn config() -> MenuConfig {
    MenuConfig::new().style(style)
}

/// The menu bar at the top of the window. Add each menu with [`menu`].
pub fn menu_bar<R>(ui: &mut Ui, add: impl FnOnce(&mut Ui) -> R) -> R {
    let bar = MenuBar::new().style(style).config(config());
    bar.ui(ui, add).inner
}

/// A menu of the menu bar, such as File: a button named `name` that opens the items `add` puts
/// in it. Use it outside a menu bar for a button that opens a menu, such as a track's menu.
pub fn menu(ui: &mut Ui, name: &str, add: impl FnOnce(&mut Ui)) -> Response {
    let button = Button::new(name).wrap_mode(TextWrapMode::Extend);
    let (response, _) = MenuButton::from_button(button).config(config()).ui(ui, add);
    response
}

/// A small icon button named `name` that opens the items `add` puts in it, such as a track's or
/// a clip's menu. Its tooltip is `name`.
pub fn icon_menu(ui: &mut Ui, icon: char, name: &str, add: impl FnOnce(&mut Ui)) -> Response {
    let side = size("control-height-small");
    let before = ui.spacing().clone();
    ui.spacing_mut().button_padding = vec2(0.0, 0.0);
    ui.spacing_mut().interact_size = vec2(side, side);
    let button = Button::new(RichText::new(icon.to_string()).size(side * 0.625))
        .corner_radius(CornerRadius::same(size("radius") as u8))
        .frame_when_inactive(false)
        .min_size(vec2(side, side));
    let (response, _) = MenuButton::from_button(button).config(config()).ui(ui, add);
    *ui.spacing_mut() = before;
    focus_ring(ui, &response, size("radius"));
    expose(ui, &response, Role::Button, name);
    response.on_hover_text(name)
}

/// An item that opens a further menu, such as Export inside File.
pub fn submenu(ui: &mut Ui, name: &str, add: impl FnOnce(&mut Ui)) -> Response {
    let unmarked = RichText::new(icons::CHECK.to_string()).color(Color32::TRANSPARENT);
    let button = Button::new((unmarked, name))
        .wrap_mode(TextWrapMode::Extend)
        .right_text(icons::CHEVRON_RIGHT.to_string());
    let (response, _) = SubMenuButton::from_button(button)
        .config(config())
        .ui(ui, add);
    expose(ui, &response, Role::MenuItem, name);
    response
}

/// An item that runs a command, with its shortcut beside its name when it has one. Clicking it
/// closes the menu.
pub fn menu_item(ui: &mut Ui, name: &str, shortcut: Option<&KeyboardShortcut>) -> Response {
    let response = item(ui, name, None, shortcut);
    expose(ui, &response, Role::MenuItem, name);
    response
}

/// An item that switches something on and off, such as Snap to Grid, with a check mark while
/// `on`.
pub fn check_item(
    ui: &mut Ui,
    name: &str,
    on: bool,
    shortcut: Option<&KeyboardShortcut>,
) -> Response {
    let response = item(ui, name, Some((icons::CHECK, on)), shortcut);
    expose(ui, &response, Role::MenuItemCheckBox, name);
    checked(ui, &response, on);
    response
}

/// An item that is one of a set of choices, such as a sample rate, with a dot while `chosen`.
pub fn radio_item(ui: &mut Ui, name: &str, chosen: bool) -> Response {
    let response = item(ui, name, Some((icons::DOT, chosen)), None);
    expose(ui, &response, Role::MenuItemRadio, name);
    checked(ui, &response, chosen);
    response
}

/// A menu item's button: its mark, shown or keeping its room, its name and its shortcut.
fn item(
    ui: &mut Ui,
    name: &str,
    mark: Option<(char, bool)>,
    shortcut: Option<&KeyboardShortcut>,
) -> Response {
    let keys = shortcut.map(|keys| ui.ctx().format_shortcut(keys));
    let ink = ui.visuals().widgets.inactive.fg_stroke.color;
    // An item without a mark keeps a mark's room, so every name in a menu starts in one line.
    let (icon, shown) = mark.unwrap_or((icons::CHECK, false));
    let ink = [Color32::TRANSPARENT, ink][usize::from(shown)];
    let button = Button::new((RichText::new(icon.to_string()).color(ink), name));
    let button = button.wrap_mode(TextWrapMode::Extend);
    let response = ui.add(button.shortcut_text(keys.unwrap_or_default()));
    // A pointer's click closes the menu by itself; one made through the accessibility interface,
    // as a screen reader's is, does not.
    if response.clicked() {
        ui.close();
    }
    response
}

fn expose(ui: &Ui, response: &Response, role: Role, name: &str) {
    ui.ctx().accesskit_node_builder(response.id, |node| {
        node.set_role(role);
        node.set_label(name);
    });
}

fn checked(ui: &Ui, response: &Response, on: bool) {
    let toggled = [Toggled::False, Toggled::True][usize::from(on)];
    ui.ctx()
        .accesskit_node_builder(response.id, |node| node.set_toggled(toggled));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ui::testing::{Window, find};
    use egui::accesskit::Action;
    use egui::{Key, Modifiers};

    #[test]
    fn an_icon_menu_is_a_small_named_button_that_opens_its_items() {
        let window = Window::new();
        let mut renamed = 0;
        let mut side = 0.0;
        let mut show = |ui: &mut Ui| {
            let button = icon_menu(ui, icons::CHEVRON_DOWN, "Track menu", |ui| {
                renamed += usize::from(menu_item(ui, "Rename", None).clicked());
            });
            side = button.rect.width();
        };
        window.act(Action::Click, (Role::Button, "Track menu"), &mut show);
        window.act(Action::Click, (Role::MenuItem, "Rename"), &mut show);
        assert_eq!((renamed, side), (1, 24.0));
    }

    #[derive(Default)]
    struct Ran {
        import: usize,
        snap: usize,
        rate: usize,
        wav: usize,
    }

    fn bar(ui: &mut Ui, ran: &mut Ran) {
        let keys = KeyboardShortcut::new(Modifiers::COMMAND, Key::I);
        menu_bar(ui, |ui| {
            menu(ui, "File", |ui| {
                ran.import += usize::from(menu_item(ui, "Import", Some(&keys)).clicked());
                submenu(ui, "Export", |ui| {
                    ran.wav += usize::from(menu_item(ui, "Export as WAV", None).clicked());
                });
            });
            menu(ui, "View", |ui| {
                ran.snap += usize::from(check_item(ui, "Snap to Grid", true, None).clicked());
                ran.rate += usize::from(radio_item(ui, "44100 Hz", false).clicked());
                radio_item(ui, "48000 Hz", true);
            });
        });
    }

    #[test]
    fn a_menu_is_a_button_that_opens_items_found_by_role_and_name() {
        let window = Window::new();
        let mut ran = Ran::default();
        let closed = window.show(|ui| bar(ui, &mut ran));
        find(&closed, Role::Button, "File");
        assert!(!closed.iter().any(|control| control.name == "Import"));

        window.act(Action::Click, (Role::Button, "File"), |ui| {
            bar(ui, &mut ran)
        });
        window.act(Action::Click, (Role::MenuItem, "Import"), |ui| {
            bar(ui, &mut ran)
        });
        assert_eq!(ran.import, 1);
        let after = window.show(|ui| bar(ui, &mut ran));
        assert!(
            !after.iter().any(|control| control.name == "Import"),
            "the menu closed"
        );
    }

    #[test]
    fn items_that_switch_and_choose_have_their_own_roles_and_read_as_checked() {
        let window = Window::new();
        let mut ran = Ran::default();
        let open = window.act(Action::Click, (Role::Button, "View"), |ui| {
            bar(ui, &mut ran)
        });
        assert_eq!(
            find(&open, Role::MenuItemCheckBox, "Snap to Grid").pressed,
            Some(true)
        );
        assert_eq!(
            find(&open, Role::MenuItemRadio, "44100 Hz").pressed,
            Some(false)
        );
        assert_eq!(
            find(&open, Role::MenuItemRadio, "48000 Hz").pressed,
            Some(true)
        );
        window.act(
            Action::Click,
            (Role::MenuItemCheckBox, "Snap to Grid"),
            |ui| {
                bar(ui, &mut ran);
            },
        );
        assert_eq!(ran.snap, 1);
    }

    #[test]
    fn a_submenu_is_a_menu_item_that_opens_its_own_items() {
        let window = Window::new();
        let mut ran = Ran::default();
        window.act(Action::Click, (Role::Button, "File"), |ui| {
            bar(ui, &mut ran)
        });
        window.act(Action::Click, (Role::MenuItem, "Export"), |ui| {
            bar(ui, &mut ran)
        });
        window.act(Action::Click, (Role::MenuItem, "Export as WAV"), |ui| {
            bar(ui, &mut ran);
        });
        assert_eq!(ran.wav, 1);
    }
}
