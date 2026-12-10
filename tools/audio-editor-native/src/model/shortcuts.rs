//! Keyboard shortcuts: the keys of each command the Shortcuts page of Preferences lists, written
//! as on Windows and Linux, such as Ctrl+X. The menus give the factory set; the changes made since
//! are kept between sessions.

use crate::model::settings;
use crate::shared::json::Json;

/// The setting the changed shortcuts are kept under among the settings of the tool.
const KEPT: &str = "shortcuts";

/// The most keys a command keeps from the settings of an earlier session.
const MOST_KEPT_KEYS: usize = 4;

/// The longest shortcut kept from the settings of an earlier session, in bytes.
const LONGEST_KEPT_KEYS: usize = 40;

/// A command the Shortcuts page lists: its id, its place in the menus, such as Edit > Cut, and
/// its keys, none or more.
#[derive(Clone, Debug, PartialEq)]
pub struct Binding {
    pub command: &'static str,
    pub path: String,
    pub keys: Vec<String>,
}

impl Binding {
    /// How Commands names it: its place in the menus and its first shortcut, such as
    /// Edit > Cut, Ctrl+X, or its place alone without a shortcut.
    pub fn listed(&self) -> String {
        match self.keys.first() {
            Some(keys) => format!("{}, {keys}", self.path),
            None => self.path.clone(),
        }
    }
}

/// The answer to Shortcut in use, which asks before Set takes a shortcut from the command that
/// has it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum InUse {
    /// OK: the shortcut moves to the chosen command.
    Move,
    /// Cancel: nothing changes.
    Cancel,
}

/// Every listed command's shortcuts: the factory set and the set now.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Shortcuts {
    factory: Vec<Binding>,
    bindings: Vec<Binding>,
}

impl Shortcuts {
    /// The shortcuts of the factory set `factory`, with the changes an earlier session kept.
    pub fn kept(factory: Vec<Binding>) -> Shortcuts {
        let mut shortcuts = Shortcuts::new(factory);
        let kept = settings::load(KEPT).and_then(|text| Json::parse(&text).ok());
        let Some(Json::Object(changes)) = kept else {
            return shortcuts;
        };
        for (command, keys) in &changes {
            shortcuts.take_kept(command, keys);
        }
        shortcuts
    }

    /// The factory set `factory`, with no changes.
    pub fn new(factory: Vec<Binding>) -> Shortcuts {
        let bindings = factory.clone();
        Shortcuts { factory, bindings }
    }

    /// Every listed command with its keys now, in menu order.
    pub fn bindings(&self) -> &[Binding] {
        &self.bindings
    }

    /// The listed command `command` with its keys now.
    pub fn binding(&self, command: &str) -> Option<&Binding> {
        self.bindings
            .iter()
            .find(|binding| binding.command == command)
    }

    /// The binding of the command other than `command` that has the shortcut `keys`, if one has.
    pub fn holder(&self, keys: &str, command: &str) -> Option<&Binding> {
        let mut others = self.bindings.iter().filter(|each| each.command != command);
        others.find(|each| each.keys.iter().any(|held| held == keys))
    }

    /// What Shortcut in use asks before `command` takes the shortcut `keys`, when another command
    /// has it.
    pub fn in_use(&self, keys: &str, command: &str) -> Option<String> {
        let holder = self.holder(keys, command)?;
        let chosen = self.binding(command)?;
        Some(format!(
            "The keyboard shortcut {keys} is already assigned to {}. Assign it to {} instead?",
            holder.path, chosen.path
        ))
    }

    /// Gives `command` the shortcut `keys` in place of its own. When another command has it,
    /// `in_use` answers Shortcut in use: Move takes it from that command, Cancel changes nothing,
    /// and with no answer nothing changes and the question is the problem.
    pub fn set(&mut self, command: &str, keys: &str, in_use: Option<InUse>) -> Result<(), String> {
        let chosen = self.position(command)?;
        if let Some(question) = self.in_use(keys, command) {
            match in_use {
                None => return Err(question),
                Some(InUse::Cancel) => return Ok(()),
                Some(InUse::Move) => self.take_from_others(keys, command),
            }
        }
        self.bindings[chosen].keys = vec![keys.to_string()];
        Ok(())
    }

    /// Removes every shortcut of `command`.
    pub fn clear(&mut self, command: &str) -> Result<(), String> {
        let chosen = self.position(command)?;
        self.bindings[chosen].keys.clear();
        Ok(())
    }

    /// Puts every shortcut back to the factory set.
    pub fn defaults(&mut self) {
        self.bindings = self.factory.clone();
    }

    /// Keeps the changes from the factory set for later sessions.
    pub fn keep(&self) {
        settings::save(KEPT, &self.changes().to_string());
    }

    /// Each command with a shortcut and its keys, by command id, as state().shortcuts gives them.
    pub fn state(&self) -> Json {
        let keyed = self.bindings.iter().filter(|each| !each.keys.is_empty());
        let member = |each: &Binding| {
            let keys = each.keys.iter().map(String::as_str).collect();
            (each.command.to_string(), keys)
        };
        Json::Object(keyed.map(member).collect())
    }

    /// Where `command` is among the listed commands.
    fn position(&self, command: &str) -> Result<usize, String> {
        let found = self
            .bindings
            .iter()
            .position(|each| each.command == command);
        found.ok_or_else(|| format!("{command} is not a command the Shortcuts page lists."))
    }

    /// Takes the shortcut `keys` from every command but `command`.
    fn take_from_others(&mut self, keys: &str, command: &str) {
        let others = self
            .bindings
            .iter_mut()
            .filter(|each| each.command != command);
        for other in others {
            other.keys.retain(|held| held != keys);
        }
    }

    /// The commands whose keys differ from the factory set's, with their keys.
    fn changes(&self) -> Json {
        let pairs = self.bindings.iter().zip(&self.factory);
        let changed = pairs.filter(|(now, factory)| now.keys != factory.keys);
        let member = |(now, _): (&Binding, &Binding)| {
            let keys = now.keys.iter().map(String::as_str).collect();
            (now.command.to_string(), keys)
        };
        Json::Object(changed.map(member).collect())
    }

    /// Gives `command` the `keys` an earlier session kept for it, unless it is no longer listed
    /// or they are not a short list of short shortcuts.
    fn take_kept(&mut self, command: &str, keys: &Json) {
        let Json::Array(keys) = keys else {
            return;
        };
        let written: Vec<String> = keys
            .iter()
            .filter_map(Json::as_str)
            .map(str::to_string)
            .collect();
        let short = written.iter().all(|each| each.len() <= LONGEST_KEPT_KEYS);
        let fits = written.len() == keys.len() && written.len() <= MOST_KEPT_KEYS && short;
        let binding = self
            .bindings
            .iter_mut()
            .find(|each| each.command == command);
        if let Some(binding) = binding.filter(|_| fits) {
            binding.keys = written;
        }
    }
}
