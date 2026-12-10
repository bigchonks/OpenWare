use super::COMMANDS;
use crate::model::session::Session;
use crate::model::shortcuts::Binding;
use crate::shared::json::Json;

fn binding(command: &'static str, path: &str, keys: &[&str]) -> Binding {
    let keys = keys.iter().map(|keys| keys.to_string()).collect();
    let path = path.to_string();
    Binding {
        command,
        path,
        keys,
    }
}

fn session() -> Session {
    let factory = vec![
        binding("edit.cut", "Edit > Cut", &["Ctrl+X"]),
        binding("edit.delete", "Edit > Delete", &["Ctrl+K", "Delete"]),
        binding("effect.fade-in", "Effect > Fading > Fade In", &[]),
    ];
    Session::new(COMMANDS.to_vec(), None).with_shortcuts(factory)
}

fn run(session: &mut Session, id: &str, args: &str) -> Result<Json, String> {
    session.run(id, &Json::parse(args).unwrap())
}

fn keys(session: &Session, command: &str) -> Vec<String> {
    let binding = session.shortcuts.binding(command).unwrap();
    binding.keys.clone()
}

#[test]
fn a_command_takes_a_free_shortcut_in_place_of_its_own() {
    let mut session = session();
    let set = r#"{"command": "effect.fade-in", "shortcut": "ctrl+alt+f"}"#;
    assert_eq!(run(&mut session, "shortcut.set", set), Ok(Json::Null));
    assert_eq!(keys(&session, "effect.fade-in"), ["Ctrl+Alt+F"]);
    let set = r#"{"command": "edit.delete", "shortcut": "Shift+Delete"}"#;
    assert_eq!(run(&mut session, "shortcut.set", set), Ok(Json::Null));
    assert_eq!(keys(&session, "edit.delete"), ["Shift+Delete"]);
    let state = session.state();
    let fade_in = state
        .get("shortcuts")
        .and_then(|all| all.get("effect.fade-in"));
    assert_eq!(fade_in, Some(&Json::Array(vec!["Ctrl+Alt+F".into()])));
}

#[test]
fn a_shortcut_in_use_moves_only_when_the_answer_says_so() {
    let mut session = session();
    let set = r#"{"command": "effect.fade-in", "shortcut": "Ctrl+X"}"#;
    let question = run(&mut session, "shortcut.set", set).unwrap_err();
    assert!(question.contains("Edit > Cut"), "{question}");
    let cancel = r#"{"command": "effect.fade-in", "shortcut": "Ctrl+X", "inUse": "cancel"}"#;
    assert_eq!(run(&mut session, "shortcut.set", cancel), Ok(Json::Null));
    assert_eq!(keys(&session, "edit.cut"), ["Ctrl+X"]);
    let moved = r#"{"command": "effect.fade-in", "shortcut": "Ctrl+X", "inUse": "move"}"#;
    assert_eq!(run(&mut session, "shortcut.set", moved), Ok(Json::Null));
    assert!(keys(&session, "edit.cut").is_empty());
    assert_eq!(keys(&session, "effect.fade-in"), ["Ctrl+X"]);
    let state = session.state();
    assert_eq!(state.get("shortcuts").unwrap().get("edit.cut"), None);
}

#[test]
fn clear_and_defaults_change_the_shortcuts_and_are_kept() {
    let mut session = session();
    let clear = r#"{"command": "edit.delete"}"#;
    assert_eq!(run(&mut session, "shortcut.clear", clear), Ok(Json::Null));
    assert!(keys(&session, "edit.delete").is_empty());
    let next = self::session();
    assert!(keys(&next, "edit.delete").is_empty());
    assert_eq!(
        run(&mut session, "shortcuts.defaults", "{}"),
        Ok(Json::Null)
    );
    assert_eq!(keys(&session, "edit.delete"), ["Ctrl+K", "Delete"]);
    assert_eq!(keys(&self::session(), "edit.delete"), ["Ctrl+K", "Delete"]);
}

#[test]
fn bad_input_changes_nothing() {
    let mut session = session();
    let long = format!(
        r#"{{"command": "edit.cut", "shortcut": "{}"}}"#,
        "Ctrl+".repeat(10_000)
    );
    let cases = [
        (
            "shortcut.set",
            r#"{"command": "edit.cut", "shortcut": "Ctrl+Nothing"}"#,
        ),
        (
            "shortcut.set",
            r#"{"command": "edit.cut", "shortcut": "Hyper+X"}"#,
        ),
        ("shortcut.set", r#"{"command": "edit.cut", "shortcut": 12}"#),
        (
            "shortcut.set",
            r#"{"command": "no.such", "shortcut": "Ctrl+Q"}"#,
        ),
        (
            "shortcut.set",
            r#"{"command": "edit.cut", "shortcut": "Q", "inUse": 1}"#,
        ),
        ("shortcut.set", long.as_str()),
        ("shortcut.set", "null"),
        ("shortcut.clear", r#"{"command": ["edit.cut"]}"#),
        ("shortcut.clear", "{}"),
    ];
    for (id, args) in cases {
        assert!(run(&mut session, id, args).is_err(), "{id} {args}");
    }
    assert_eq!(keys(&session, "edit.cut"), ["Ctrl+X"]);
}
