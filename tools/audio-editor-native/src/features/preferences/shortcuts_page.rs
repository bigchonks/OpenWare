//! The Shortcuts page of Preferences: the commands by menu, by name or by key, a search, the
//! shortcut of the chosen command, and Set, Clear, Defaults, Import and Export. Its changes take
//! effect with OK, which runs the command of each in turn.

use super::shortcut_file::{export_shortcuts, import_shortcuts};
use crate::model::session::Request;
use crate::model::shortcuts::{Binding, InUse, Shortcuts};
use crate::shared::chosen_files::picked_file;
use crate::shared::json::Json;
use crate::shared::keys::{read, written};
use crate::shared::text::{translate, translate_path};
use eframe::egui::{Context, Event, Id, Key, KeyboardShortcut, Ui};
use openware_native::files::{self, Ask};
use openware_native::text::{t, t_with};
use openware_native::ui::{self, Choice, Notice};

/// The name of the page: its tab and its tabpanel.
pub const SHORTCUTS: &str = "Shortcuts";

/// The dialogs Import and Export open, by the names they are kept under.
const IMPORT: &str = "shortcuts.import";
const EXPORT: &str = "shortcuts.export";

/// Gives up the dialogs still open, as Preferences closes.
pub fn give_up() {
    [IMPORT, EXPORT].into_iter().for_each(files::give_up);
}

/// How Commands orders the commands.
#[derive(Clone, Copy, PartialEq)]
enum View {
    /// By menu, in menu order.
    Tree,
    /// By the command's name.
    Name,
    /// By key, those without a shortcut last.
    Key,
}

/// The views' radio buttons, in order.
const VIEWS: [(View, &str); 3] = [
    (View::Tree, "Tree"),
    (View::Name, "Name"),
    (View::Key, "Key"),
];

/// What the page shows while Preferences is open.
#[derive(Clone)]
pub struct ShortcutsPage {
    /// The shortcuts with the changes made on the page.
    shortcuts: Shortcuts,
    /// The command of each change, which OK runs in order.
    changes: Vec<Request>,
    view: View,
    search: String,
    /// The command chosen in Commands.
    chosen: Option<&'static str>,
    /// What the Shortcut field holds.
    keys: String,
    /// The shortcut and the command Shortcut in use asks about while it is open.
    asking: Option<(String, &'static str)>,
    /// Why Import or Export failed, until the next one.
    problem: Option<String>,
}

impl ShortcutsPage {
    /// The page as it opens on the shortcuts `shortcuts`, with no changes.
    pub fn new(shortcuts: &Shortcuts) -> ShortcutsPage {
        ShortcutsPage {
            shortcuts: shortcuts.clone(),
            changes: Vec::new(),
            view: View::Tree,
            search: String::new(),
            chosen: None,
            keys: String::new(),
            asking: None,
            problem: None,
        }
    }

    /// The commands OK runs: one for each change made on the page, in order.
    pub fn changes(&self) -> &[Request] {
        &self.changes
    }

    /// The commands the view and Search show, in the view's order. Search and the Name view go by
    /// the names Commands shows.
    fn listed(&self) -> Vec<&Binding> {
        let search = self.search.to_lowercase();
        let found = |binding: &&Binding| shown(binding).to_lowercase().contains(&search);
        let mut listed: Vec<&Binding> = self.shortcuts.bindings().iter().filter(found).collect();
        match self.view {
            View::Tree => {}
            View::Name => listed.sort_by_cached_key(|binding| translate(name_of(binding))),
            View::Key => {
                listed.sort_by_key(|binding| (binding.keys.is_empty(), binding.keys.first()))
            }
        }
        listed
    }

    /// Chooses the command `command` in Commands, which puts its shortcut in the Shortcut field.
    fn choose(&mut self, command: &'static str) {
        let binding = self.shortcuts.binding(command);
        let keys = binding.and_then(|binding| binding.keys.first());
        self.keys = keys.cloned().unwrap_or_default();
        self.chosen = Some(command);
    }

    /// Set: gives the chosen command the shortcut the Shortcut field holds, asking Shortcut in
    /// use first when another command has it.
    fn set(&mut self) {
        let (Some(command), Some(keys)) = (self.chosen, read(&self.keys)) else {
            return;
        };
        let keys = written(&keys);
        if self.shortcuts.in_use(&keys, command).is_some() {
            self.asking = Some((keys, command));
            return;
        }
        self.give(command, keys, None);
    }

    /// Gives `command` the shortcut `keys`, moving it from the command that has it when
    /// `in_use` says so, and keeps the change for OK.
    fn give(&mut self, command: &'static str, keys: String, in_use: Option<InUse>) {
        if self.shortcuts.set(command, &keys, in_use).is_err() {
            return;
        }
        let mut args = vec![
            ("command", command.into()),
            ("shortcut", keys.as_str().into()),
        ];
        if in_use == Some(InUse::Move) {
            args.push(("inUse", "move".into()));
        }
        self.changes.push(("shortcut.set", Json::object(args)));
        self.keys = keys;
    }

    /// Clear: removes the chosen command's shortcut.
    fn clear(&mut self) {
        let Some(command) = self.chosen else {
            return;
        };
        if self.shortcuts.clear(command).is_ok() {
            let args = Json::object([("command", command.into())]);
            self.changes.push(("shortcut.clear", args));
            self.keys.clear();
        }
    }

    /// Defaults: puts every shortcut back to the factory set.
    fn defaults(&mut self) {
        self.shortcuts.defaults();
        self.changes.push(("shortcuts.defaults", Json::Null));
        if let Some(command) = self.chosen {
            self.choose(command);
        }
    }

    /// The shortcuts of the file chosen for Import, one Export saved, once it is: each is set as
    /// Set and Clear do.
    fn import(&mut self) {
        let Some(path) = picked_file(IMPORT) else {
            return;
        };
        match import_shortcuts(&path) {
            Ok(read) => self.take_imported(read),
            Err(problem) => self.problem = Some(problem),
        }
    }

    /// Gives each command of `imported` its shortcut, or none, moving a shortcut another command
    /// has.
    fn take_imported(&mut self, imported: Vec<(String, Option<String>)>) {
        self.problem = None;
        for (command, keys) in imported {
            let found = self.shortcuts.binding(&command);
            let Some(command) = found.map(|binding| binding.command) else {
                continue;
            };
            self.chosen = Some(command);
            match keys {
                Some(keys) => self.give(command, keys, Some(InUse::Move)),
                None => self.clear(),
            }
        }
        self.chosen = None;
        self.keys.clear();
    }

    /// Saves every command's name and shortcut as the XML file named for Export, once it is.
    fn export(&mut self) {
        let Some(path) = picked_file(EXPORT) else {
            return;
        };
        self.problem = export_shortcuts(&path, self.shortcuts.bindings()).err();
    }
}

/// The name of the command `binding`, the last part of its place, such as Cut of Edit > Cut.
fn name_of(binding: &Binding) -> &str {
    let path = binding.path.as_str();
    path.rsplit(" > ").next().unwrap_or(path)
}

/// How Commands names `binding`: its place in the menus and its first shortcut, such as
/// Edit > Cut, Ctrl+X, in the language the editor is shown in.
fn shown(binding: &Binding) -> String {
    let place = translate_path(&binding.path);
    match binding.keys.first() {
        Some(keys) => format!("{place}, {keys}"),
        None => place,
    }
}

/// The page's controls beside Commands, with Shortcut in use over the dialog while it asks.
pub fn shortcuts_page(ui: &mut Ui, page: &mut ShortcutsPage) {
    ui.horizontal_top(|ui| {
        ui.vertical(|ui| controls(ui, page));
        commands_list(ui, page);
    });
    in_use_question(ui.ctx(), page);
}

/// The views, Search, the Shortcut field and the buttons, then why Import or Export failed, if
/// one did.
fn controls(ui: &mut Ui, page: &mut ShortcutsPage) {
    ui::form(ui, &translate(SHORTCUTS), |form| {
        form.row(&t("View"), |ui| view_choice(ui, page));
        form.text(&t("Search"), &mut page.search);
        form.row(&t("Shortcut"), |ui| shortcut_field(ui, &mut page.keys));
    });
    edit_buttons(ui, page);
    file_buttons(ui, page);
    if let Some(problem) = &page.problem {
        ui::notice(ui, Notice::Danger, &translate(SHORTCUTS), problem);
    }
}

/// The radio buttons Tree, Name and Key, which order Commands.
fn view_choice(ui: &mut Ui, page: &mut ShortcutsPage) {
    ui.horizontal(|ui| {
        for (view, name) in VIEWS {
            if ui::radio(ui, &translate(name), page.view == view).clicked() {
                page.view = view;
            }
        }
    });
}

/// Commands: the commands the view and Search show, each named with its place and shortcut, such
/// as Edit > Cut, Ctrl+X. Choosing one puts its shortcut in the Shortcut field.
fn commands_list(ui: &mut Ui, page: &mut ShortcutsPage) {
    let listed = page.listed();
    let names: Vec<String> = listed.iter().map(|binding| shown(binding)).collect();
    let rows: Vec<&str> = names.iter().map(String::as_str).collect();
    let chosen = listed
        .iter()
        .position(|binding| Some(binding.command) == page.chosen);
    let picked = ui::list(ui, &t("Commands"), &rows, chosen);
    let picked = picked.map(|at| listed[at].command);
    if let Some(command) = picked {
        page.choose(command);
    }
}

/// Set and Clear, for the chosen command, and Defaults.
fn edit_buttons(ui: &mut Ui, page: &mut ShortcutsPage) {
    ui.horizontal(|ui| {
        let chosen = page.chosen.is_some();
        let can_set = chosen && read(&page.keys).is_some();
        if ui
            .add_enabled_ui(can_set, |ui| ui::button(ui, &t("Set")))
            .inner
            .clicked()
        {
            page.set();
        }
        if ui
            .add_enabled_ui(chosen, |ui| ui::button(ui, &t("Clear")))
            .inner
            .clicked()
        {
            page.clear();
        }
        if ui::button(ui, &t("Defaults")).clicked() {
            page.defaults();
        }
    });
}

/// Import and Export, which read and save the shortcuts as an XML file.
fn file_buttons(ui: &mut Ui, page: &mut ShortcutsPage) {
    ui.horizontal(|ui| {
        if ui::button(ui, &t("Import")).clicked() {
            let ask = Ask::new(t("Import Shortcuts")).kind(t("XML files"), &["xml"]);
            files::ask(IMPORT, files::open(&ask));
        }
        if ui::button(ui, &t("Export")).clicked() {
            let ask = Ask::new(t("Export Shortcuts")).kind(t("XML files"), &["xml"]);
            files::ask(EXPORT, files::save(&ask.named("shortcuts.xml")));
        }
    });
    page.import();
    page.export();
}

fn field_id() -> Id {
    Id::unique("Shortcut field")
}

/// The Shortcut field: pressing keys while it has the keyboard focus fills it with them, written
/// as the menus show them. Tab and Escape keep their own work.
fn shortcut_field(ui: &mut Ui, keys: &mut String) {
    let field = ui::text_field(ui, &t("Shortcut"), keys);
    ui.data_mut(|data| data.insert_temp(field_id(), field.id));
    if !field.has_focus() {
        return;
    }
    let pressed = ui.input(|input| input.events.iter().rev().find_map(pressed_keys));
    if let Some(pressed) = pressed {
        *keys = written(&pressed);
    }
}

/// The shortcut a key press `event` gives, unless it is of Tab or Escape.
fn pressed_keys(event: &Event) -> Option<KeyboardShortcut> {
    let Event::Key {
        key,
        pressed: true,
        modifiers,
        ..
    } = *event
    else {
        return None;
    };
    let own = matches!(key, Key::Tab | Key::Escape);
    (!own).then(|| KeyboardShortcut::new(modifiers, key))
}

/// Whether the Shortcut field has the keyboard focus, so that the keys pressed go to it as they
/// are rather than cutting, copying or pasting text.
pub fn capturing_keys(context: &Context) -> bool {
    let field = context.data(|data| data.get_temp::<Id>(field_id()));
    field.is_some() && context.memory(|memory| memory.focused()) == field
}

/// Shortcut in use, while it asks before a shortcut moves: OK moves it to the chosen command,
/// Cancel or Escape leaves it where it is.
fn in_use_question(context: &Context, page: &mut ShortcutsPage) {
    let Some((keys, command)) = page.asking.clone() else {
        return;
    };
    let text = in_use_text(&page.shortcuts, &keys, command);
    let shown = ui::dialog(context, &t("Shortcut in use"), |ui| {
        ui.label(&text);
        ui::dialog_buttons(ui, &t("OK"), true)
    });
    if shown.dismissed || shown.inner.is_some() {
        page.asking = None;
    }
    if shown.inner == Some(Choice::Apply) {
        page.give(command, keys, Some(InUse::Move));
    }
}

/// What Shortcut in use asks before `command` takes the shortcut `keys` from the command that
/// has it, naming both by their places in the menus.
fn in_use_text(shortcuts: &Shortcuts, keys: &str, command: &str) -> String {
    let place = |binding: Option<&Binding>| binding.map(|binding| translate_path(&binding.path));
    let holder = place(shortcuts.holder(keys, command)).unwrap_or_default();
    let chosen = place(shortcuts.binding(command)).unwrap_or_default();
    let values: [(&str, &dyn std::fmt::Display); 3] =
        [("keys", &keys), ("holder", &holder), ("chosen", &chosen)];
    t_with(
        "The keyboard shortcut {keys} is already assigned to {holder}. Assign it to {chosen} instead?",
        &values,
    )
}
