use super::{CATALOG, respond};
use crate::app::commands;
use crate::model::session::Session;
use crate::shared::json::Json;

fn start() -> Session {
    Session::new(commands(), None)
}

#[test]
fn a_response_carries_the_request_id_and_its_result() {
    let mut session = start();
    let response = respond(&mut session, r#"{"id": 7, "op": "commands"}"#, start);
    assert_eq!(response.get("id"), Some(&Json::Number(7.0)));
    assert_eq!(response.get("ok"), Some(&Json::Bool(true)));
    let ids = response
        .get("result")
        .map(Json::as_array)
        .unwrap_or_default();
    assert!(ids.iter().any(|id| id.as_str() == Some("effect.fade-in")));
}

#[test]
fn a_request_that_cannot_be_answered_gives_its_problem() {
    let mut session = start();
    let response = respond(&mut session, r#"{"id": 1, "op": "fly"}"#, start);
    assert_eq!(response.get("ok"), Some(&Json::Bool(false)));
    let error = response.get("error").and_then(Json::as_str);
    assert_eq!(
        error,
        Some("fly is not a request of the headless protocol.")
    );
}

/// An AI app that is told of an argument named True gives one the editor does not know.
#[test]
fn a_switch_is_described_by_the_name_it_has() {
    let catalog = Json::parse(CATALOG).unwrap_or(Json::Null);
    let commands = catalog.get("commands").map(Json::as_array);
    let commands = commands.unwrap_or_default();
    let names = |command: &str| -> Vec<String> {
        let named = |each: &&Json| each.get("id").and_then(Json::as_str) == Some(command);
        let args = commands
            .iter()
            .find(named)
            .and_then(|found| found.get("args"));
        let name = |arg: &Json| arg.get("name")?.as_str().map(str::to_owned);
        let args = args.map(Json::as_array).unwrap_or_default();
        args.iter().filter_map(name).collect()
    };
    assert!(names("track.mute").contains(&"on".to_owned()));
}
