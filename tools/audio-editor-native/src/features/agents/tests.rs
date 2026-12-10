use super::respond;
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
