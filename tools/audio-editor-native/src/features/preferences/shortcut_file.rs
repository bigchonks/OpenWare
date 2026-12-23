//! The XML file of keyboard shortcuts the Shortcuts page exports and imports: one command element
//! for each command, with its id, its place in the menus and its first shortcut, empty for none.
//! What goes wrong is told in the language the editor is shown in.

use crate::model::shortcuts::Binding;
use openware_native::files;
use openware_native::text::{t, t_with};
use std::path::Path;

/// The largest shortcuts file Import reads, in bytes.
const LARGEST: u64 = 1 << 20;

/// Saves the id, place and first shortcut of each of `bindings` in the XML file at `path`.
pub fn export_shortcuts(path: &Path, bindings: &[Binding]) -> Result<(), String> {
    let mut text = String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<shortcuts>\n");
    for binding in bindings {
        let keys = binding.keys.first().map_or("", String::as_str);
        text += &format!(
            "  <command id=\"{}\" name=\"{}\" key=\"{}\"/>\n",
            escaped(binding.command),
            escaped(&binding.path),
            escaped(keys)
        );
    }
    text += "</shortcuts>\n";
    let unsaved = |error: std::io::Error| {
        t_with(
            "The shortcuts cannot be saved: {error}",
            &[("error", &error)],
        )
    };
    files::write(path, text.as_bytes()).map_err(unsaved)
}

/// The commands of the XML file at `path`, in order, each by its id with its shortcut, None for
/// none.
pub fn import_shortcuts(path: &Path) -> Result<Vec<(String, Option<String>)>, String> {
    let unreadable = |error: std::io::Error| {
        t_with(
            "The shortcuts cannot be read: {error}",
            &[("error", &error)],
        )
    };
    let size = files::size(path).map_err(unreadable)?;
    if size > LARGEST {
        return Err(t("The file is too large to be a shortcuts file."));
    }
    let text = files::read_text(path).map_err(unreadable)?;
    if !text.contains("<shortcuts>") {
        return Err(t("The file is not a shortcuts file that Export saved."));
    }
    let commands = text.split("<command ").skip(1);
    Ok(commands.filter_map(command_of).collect())
}

/// The id and shortcut of the command element whose attributes start `element`.
fn command_of(element: &str) -> Option<(String, Option<String>)> {
    let attributes = element.split("/>").next()?;
    let id = attribute(attributes, "id")?;
    let keys = attribute(attributes, "key").filter(|keys| !keys.is_empty());
    Some((id, keys))
}

/// The value of the attribute `name` among `attributes`.
fn attribute(attributes: &str, name: &str) -> Option<String> {
    let start = format!(" {name}=\"");
    let padded = format!(" {attributes}");
    let (_, rest) = padded.split_once(&start)?;
    let (value, _) = rest.split_once('"')?;
    Some(unescaped(value))
}

/// `text` with the characters XML reserves written as entities.
fn escaped(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// `text` with the entities `escaped` writes read back.
fn unescaped(text: &str) -> String {
    text.replace("&quot;", "\"")
        .replace("&gt;", ">")
        .replace("&lt;", "<")
        .replace("&amp;", "&")
}
