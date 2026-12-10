//! Keyboard shortcuts, written as the menus and tooltips show them: a key with the modifiers held
//! with it, Ctrl being Command on macOS.

use crate::model::shortcuts::{Binding, Shortcuts};
use eframe::egui::{Context, Id, Key, KeyboardShortcut, Modifiers, Ui};
use std::sync::Arc;

/// The shortcut of `key` held with `modifiers`.
const fn keys(modifiers: Modifiers, key: Key) -> Option<KeyboardShortcut> {
    Some(KeyboardShortcut::new(modifiers, key))
}

pub const fn key(key: Key) -> Option<KeyboardShortcut> {
    keys(Modifiers::NONE, key)
}

pub const fn ctrl(key: Key) -> Option<KeyboardShortcut> {
    keys(Modifiers::COMMAND, key)
}

pub const fn shift(key: Key) -> Option<KeyboardShortcut> {
    keys(Modifiers::SHIFT, key)
}

pub const fn alt(key: Key) -> Option<KeyboardShortcut> {
    keys(Modifiers::ALT, key)
}

pub const fn ctrl_shift(key: Key) -> Option<KeyboardShortcut> {
    keys(Modifiers::COMMAND.plus(Modifiers::SHIFT), key)
}

pub const fn shift_alt(key: Key) -> Option<KeyboardShortcut> {
    keys(Modifiers::SHIFT.plus(Modifiers::ALT), key)
}

pub const fn ctrl_alt(key: Key) -> Option<KeyboardShortcut> {
    keys(Modifiers::COMMAND.plus(Modifiers::ALT), key)
}

/// The longest shortcut read, in bytes: Ctrl+Alt+Shift with the longest key name fits.
const LONGEST: usize = 40;

/// `keys` as the spec writes them: Ctrl, Shift and Alt in that order, then the key, a mark such
/// as a comma by itself and an arrow as ArrowLeft, such as Ctrl+Shift+Alt+U or Alt+,.
pub fn written(keys: &KeyboardShortcut) -> String {
    let modifiers = keys.modifiers;
    let held = [
        (modifiers.command || modifiers.ctrl, "Ctrl"),
        (modifiers.shift, "Shift"),
        (modifiers.alt, "Alt"),
    ];
    let mut parts: Vec<&str> = held
        .iter()
        .filter(|(on, _)| *on)
        .map(|(_, name)| *name)
        .collect();
    parts.push(key_written(keys.logical_key));
    parts.join("+")
}

/// The key `key` as the spec writes it.
fn key_written(key: Key) -> &'static str {
    match key {
        Key::ArrowLeft => "ArrowLeft",
        Key::ArrowRight => "ArrowRight",
        Key::ArrowUp => "ArrowUp",
        Key::ArrowDown => "ArrowDown",
        Key::Comma => ",",
        Key::Period => ".",
        Key::OpenBracket => "[",
        Key::CloseBracket => "]",
        Key::Semicolon => ";",
        Key::Slash => "/",
        Key::Backslash => "\\",
        Key::Quote => "'",
        Key::Backtick => "`",
        Key::Equals => "=",
        Key::Minus => "-",
        other => other.name(),
    }
}

/// The shortcut `text` writes, such as Ctrl+Alt+F: Ctrl, Alt and Shift in any order, then one
/// key by its name. None when it writes none.
pub fn read(text: &str) -> Option<KeyboardShortcut> {
    if text.len() > LONGEST {
        return None;
    }
    let (held, name) = text.rsplit_once('+').unwrap_or(("", text));
    let key = Key::from_name(name)?;
    let mut modifiers = Modifiers::NONE;
    for modifier in held.split('+').filter(|part| !part.is_empty()) {
        modifiers = modifiers.plus(modifier_named(modifier)?);
    }
    Some(KeyboardShortcut::new(modifiers, key))
}

/// The modifier `name` names: Ctrl, which is Command on macOS, Alt or Shift, in any case.
fn modifier_named(name: &str) -> Option<Modifiers> {
    match name.to_lowercase().as_str() {
        "ctrl" => Some(Modifiers::COMMAND),
        "alt" => Some(Modifiers::ALT),
        "shift" => Some(Modifiers::SHIFT),
        _ => None,
    }
}

/// The shortcut each listed command's menu item shows now, its first, which the window keeps in
/// the context each frame for the menus to read.
#[derive(Clone, Default)]
struct Shown(Arc<Vec<(&'static str, Option<KeyboardShortcut>)>>);

fn shown_id() -> Id {
    Id::unique("shortcuts shown")
}

/// Keeps the shortcuts of `shortcuts` for the menus to show this frame.
pub fn show_shortcuts(context: &Context, shortcuts: &Shortcuts) {
    let first = |binding: &Binding| {
        let keys = binding.keys.first().and_then(|keys| read(keys));
        (binding.command, keys)
    };
    let shown = Shown(Arc::new(shortcuts.bindings().iter().map(first).collect()));
    context.data_mut(|data| data.insert_temp(shown_id(), shown));
}

/// The shortcut the menu item of `command` shows: the first it has now, or `own`, the menus'
/// own, for a command the Shortcuts page does not list.
pub fn shown(ui: &Ui, command: &str, own: Option<KeyboardShortcut>) -> Option<KeyboardShortcut> {
    let Shown(listed) = ui.data(|data| data.get_temp::<Shown>(shown_id()).unwrap_or_default());
    let found = listed.iter().find(|(listed, _)| *listed == command);
    found.map_or(own, |(_, keys)| *keys)
}
