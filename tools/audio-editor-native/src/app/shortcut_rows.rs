//! The rows Help > Keyboard Shortcuts lists, every command with a factory shortcut grouped by
//! menu, and the commands the Shortcuts page of Preferences lists, each with its place in the
//! menus and its factory shortcuts.

use super::effect_menu::{ANALYZERS, GROUPS};
use super::{file_menu::file_items, menus::Item, menus::KEYED, transport_menu::CURSOR_KEYS};
use crate::features::help::{self, Row};
use crate::model::shortcuts::Binding;
use crate::model::{effect::Effect, project::Project, session::Command};
use crate::shared::{json::Json, keys::written};
use eframe::egui::KeyboardShortcut;

/// Help > Keyboard Shortcuts, which gives the rows the dialog lists.
pub(super) const KEYBOARD_SHORTCUTS: Command =
    Command::new("help.keyboard-shortcuts", keyboard_shortcuts);

/// The menus in menu bar order, which the rows follow.
const MENUS: [&str; 8] = [
    "File",
    "Edit",
    "Select",
    "View",
    "Transport",
    "Tracks",
    "Effect",
    "Extra",
];

/// A command of the menus: its place in them, such as Edit > Remove Special, its name, its id and
/// its factory shortcut.
type Placed = (
    &'static str,
    &'static str,
    &'static str,
    Option<KeyboardShortcut>,
);

/// Every command of the menus with a factory shortcut or none, in menu order: the File menu's
/// items, the items of the other menus, then the keys that move the cursor.
fn placed() -> impl Iterator<Item = Placed> {
    let file = file_items().map(|(path, (name, id, keys, _))| (path, name, id, keys));
    let groups = KEYED
        .into_iter()
        .chain([("Extra > Cursor", &CURSOR_KEYS[..])]);
    let items = groups.flat_map(|(path, items)| {
        let item = move |item: &Item| (path, item.name, item.command, item.keys);
        items.iter().map(item)
    });
    file.chain(items)
}

/// Every command with a shortcut, grouped by menu in menu bar order, each once with all its
/// shortcuts.
pub(super) fn rows() -> Vec<Row> {
    let mut rows: Vec<Row> = Vec::new();
    for (path, name, _, keys) in placed() {
        let Some(keys) = keys else { continue };
        let menu = first_menu(path);
        match rows
            .iter_mut()
            .find(|row| (row.menu, row.name) == (menu, name))
        {
            Some(row) => row.keys.push(keys),
            None => rows.push(Row {
                menu,
                name,
                keys: vec![keys],
            }),
        }
    }
    rows.sort_by_key(|row| MENUS.iter().position(|menu| *menu == row.menu));
    rows
}

/// The first menu of the place `path`, such as Edit of Edit > Remove Special.
fn first_menu(path: &'static str) -> &'static str {
    path.split(" > ").next().unwrap_or(path)
}

/// The commands the Shortcuts page lists, in menu order, each once with its place in the menus,
/// such as Edit > Cut, and all its factory shortcuts: those of the menus, then the effects of
/// `effects` in the Effect, Generate, Analyze and Tools menus.
pub(super) fn factory(effects: &[&'static Effect]) -> Vec<Binding> {
    let mut bindings: Vec<Binding> = Vec::new();
    for (path, name, command, keys) in placed() {
        let keys = keys.map(|keys| written(&keys));
        add(&mut bindings, (format!("{path} > {name}"), command), keys);
    }
    for (path, command) in effect_places(effects) {
        add(&mut bindings, (path, command), None);
    }
    bindings
}

/// Adds the shortcut `keys` of the command `command` at `path` to `bindings`, with a binding of
/// its own the first time the command comes.
fn add(bindings: &mut Vec<Binding>, (path, command): (String, &'static str), keys: Option<String>) {
    if !bindings.iter().any(|each| each.command == command) {
        let keys = Vec::new();
        bindings.push(Binding {
            command,
            path,
            keys,
        });
    }
    let found = bindings.iter_mut().find(|each| each.command == command);
    let (Some(binding), Some(keys)) = (found, keys) else {
        return;
    };
    if !binding.keys.contains(&keys) {
        binding.keys.push(keys);
    }
}

/// Each effect of `effects` with its place in the menus, such as Effect > Fading > Fade In, as
/// Group by category places it: the Effect menu's by group, then the generators, the analyzers
/// and the Tools menu's.
fn effect_places(effects: &[&'static Effect]) -> Vec<(String, &'static str)> {
    let place = |menu: &str, effect: &Effect| (format!("{menu} > {}", effect.name), effect.command);
    let mut places = Vec::new();
    for group in GROUPS {
        let grouped = effects.iter().filter(|effect| effect.group == group);
        places.extend(grouped.map(|effect| place(&format!("Effect > {group}"), effect)));
    }
    let generators = effects.iter().filter(|effect| effect.generates());
    places.extend(generators.map(|effect| place("Generate", effect)));
    for menu in ["Analyze", "Tools"] {
        let listed = effects.iter().filter(|effect| effect.group == menu);
        places.extend(listed.map(|effect| place(menu, effect)));
    }
    let analyzers = ANALYZERS.iter();
    places.extend(analyzers.map(|(name, command)| (format!("Analyze > {name}"), *command)));
    places
}

/// The rows the `search` argument keeps, as Keyboard Shortcuts' Search does.
fn keyboard_shortcuts(_: &mut Project, args: &Json) -> Result<Json, String> {
    Ok(help::listed(&rows(), args))
}

#[cfg(test)]
mod tests {
    use super::{factory, placed};
    use crate::app::new_session;
    use crate::shared::keys::{read, written};

    #[test]
    fn every_factory_shortcut_reads_back_as_the_menus_give_it() {
        for (path, name, _, keys) in placed() {
            let Some(keys) = keys else { continue };
            assert_eq!(read(&written(&keys)), Some(keys), "{path} > {name}");
        }
    }

    #[test]
    fn the_shortcuts_page_lists_each_command_once_at_its_place() {
        let session = new_session(None);
        let bindings = factory(&session.effects());
        let place = |command: &str| {
            let found = bindings.iter().find(|each| each.command == command);
            found.map(|each| each.listed())
        };
        assert_eq!(place("edit.cut").as_deref(), Some("Edit > Cut, Ctrl+X"));
        let fade_in = place("effect.fade-in");
        assert_eq!(fade_in.as_deref(), Some("Effect > Fading > Fade In"));
        let delete = bindings.iter().find(|each| each.command == "edit.delete");
        let keys = delete.map(|each| each.keys.clone()).unwrap_or_default();
        assert_eq!(keys, ["Ctrl+K", "Delete", "Backspace"]);
        let mut commands: Vec<&str> = bindings.iter().map(|each| each.command).collect();
        commands.sort_unstable();
        commands.dedup();
        assert_eq!(commands.len(), bindings.len());
    }
}
