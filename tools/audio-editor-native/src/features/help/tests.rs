use super::{COMMANDS, Row, listed};
use crate::model::session::Session;
use crate::shared::json::Json;
use eframe::egui::{Key, KeyboardShortcut, Modifiers};

#[test]
fn about_names_the_editor_and_its_version() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let about = session.run("help.about", &Json::Null).unwrap_or(Json::Null);
    assert_eq!(
        about.get("name").and_then(Json::as_str),
        Some("Audio editor")
    );
    let version = about.get("version").and_then(Json::as_str);
    assert_eq!(version, Some(openware_native::version()));
}

fn rows() -> Vec<Row> {
    let row = |menu, name, keys: &[KeyboardShortcut]| Row {
        menu,
        name,
        keys: keys.to_vec(),
    };
    let ctrl = |key| KeyboardShortcut::new(Modifiers::COMMAND, key);
    vec![
        row("Edit", "Trim Audio", &[ctrl(Key::T)]),
        row(
            "Edit",
            "Delete",
            &[
                ctrl(Key::K),
                KeyboardShortcut::new(Modifiers::NONE, Key::Delete),
            ],
        ),
        row(
            "Transport",
            "Play/Stop",
            &[KeyboardShortcut::new(Modifiers::NONE, Key::Space)],
        ),
    ]
}

fn names(listed: &Json) -> Vec<&str> {
    let names = listed.as_array().iter().map(|row| row.get("name"));
    names
        .map(|name| name.and_then(Json::as_str).unwrap_or_default())
        .collect()
}

#[test]
fn keyboard_shortcuts_lists_every_row_with_its_shortcuts_written_as_on_windows() {
    let listed = listed(&rows(), &Json::Null);
    assert_eq!(names(&listed), ["Trim Audio", "Delete", "Play/Stop"]);
    let delete = &listed.as_array()[1];
    assert_eq!(delete.get("menu").and_then(Json::as_str), Some("Edit"));
    let shortcuts = delete.get("shortcuts").map_or(&[][..], Json::as_array);
    assert_eq!(shortcuts, [Json::from("Ctrl+K"), Json::from("Delete")]);
}

#[test]
fn search_keeps_the_rows_whose_name_or_shortcut_holds_it_ignoring_case() {
    let search = |text: &str| Json::object([("search", text.into())]);
    assert_eq!(names(&listed(&rows(), &search("trim"))), ["Trim Audio"]);
    assert_eq!(
        names(&listed(&rows(), &search("ctrl+"))),
        ["Trim Audio", "Delete"]
    );
    assert_eq!(names(&listed(&rows(), &search("SPACE"))), ["Play/Stop"]);
    assert!(names(&listed(&rows(), &search("zoom"))).is_empty());
}
