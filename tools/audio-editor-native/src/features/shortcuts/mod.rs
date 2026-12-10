//! Changing keyboard shortcuts on the Shortcuts page of Preferences (audio.shortcuts): giving a
//! command a shortcut in place of its own, removing a command's shortcut, and putting every
//! shortcut back to the factory set. The page itself is one of the Preferences dialog's.

#[cfg(test)]
mod tests;

use crate::model::session::Command;
use crate::model::shortcuts::{InUse, Shortcuts};
use crate::shared::json::Json;
use crate::shared::keys::{read, written};

pub const COMMANDS: [Command; 3] = [
    Command::shortcuts("shortcut.set", set),
    Command::shortcuts("shortcut.clear", clear),
    Command::shortcuts("shortcuts.defaults", defaults),
];

/// Gives the command `command` the shortcut `shortcut` in place of its own, as Set and then OK
/// do. When another command has it, `inUse` answers Shortcut in use: move takes it from that
/// command, cancel changes nothing; without an answer then, nothing changes and the call rejects
/// with the question.
fn set(shortcuts: &mut Shortcuts, args: &Json) -> Result<Json, String> {
    let command = command_arg(args)?;
    let keys = keys_arg(args)?;
    let in_use = in_use_arg(args)?;
    shortcuts.set(command, &keys, in_use)?;
    shortcuts.keep();
    Ok(Json::Null)
}

/// Removes the shortcut of the command `command`, as Clear and then OK do.
fn clear(shortcuts: &mut Shortcuts, args: &Json) -> Result<Json, String> {
    shortcuts.clear(command_arg(args)?)?;
    shortcuts.keep();
    Ok(Json::Null)
}

/// Puts every shortcut back to the factory set, as Defaults and then OK do.
fn defaults(shortcuts: &mut Shortcuts, _: &Json) -> Result<Json, String> {
    shortcuts.defaults();
    shortcuts.keep();
    Ok(Json::Null)
}

/// The command id the `command` argument names.
fn command_arg(args: &Json) -> Result<&str, String> {
    let command = args.get("command").and_then(Json::as_str);
    command.ok_or_else(|| "Choose a command by its id, such as edit.cut.".to_string())
}

/// The shortcut the `shortcut` argument writes, as the spec writes it, such as Ctrl+Alt+F.
fn keys_arg(args: &Json) -> Result<String, String> {
    let text = args.get("shortcut").and_then(Json::as_str);
    let keys = text.and_then(read);
    let problem = || "Give the keys as they are written, such as Ctrl+Alt+F.".to_string();
    keys.map(|keys| written(&keys)).ok_or_else(problem)
}

/// The answer to Shortcut in use the `inUse` argument gives: move, cancel or none.
fn in_use_arg(args: &Json) -> Result<Option<InUse>, String> {
    match args.get("inUse") {
        None | Some(Json::Null) => Ok(None),
        Some(answer) => match answer.as_str() {
            Some("move") => Ok(Some(InUse::Move)),
            Some("cancel") => Ok(Some(InUse::Cancel)),
            _ => Err(format!(
                "{answer} is not an answer to Shortcut in use: move or cancel."
            )),
        },
    }
}
