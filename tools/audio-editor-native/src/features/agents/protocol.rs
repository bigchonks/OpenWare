//! The headless line protocol (NativeRequest and NativeResponse in
//! packages/tool-sdk/src/headless/index.ts): one JSON request in, one JSON response out.

use crate::model::{recovery, session::Session};
use crate::shared::json::Json;

/// The response to the request `line`, with its id. `start` makes the session app.restart opens.
pub fn respond(session: &mut Session, line: &str, start: fn() -> Session) -> Json {
    let (id, answer) = match Json::parse(line) {
        Ok(request) => (request.get("id").cloned(), answer(session, &request, start)),
        Err(error) => (None, Err(error)),
    };
    let id = ("id", id.unwrap_or(Json::Null));
    match answer {
        Ok(result) => Json::object([id, ("ok", Json::Bool(true)), ("result", result)]),
        Err(error) => Json::object([
            id,
            ("ok", Json::Bool(false)),
            ("error", error.as_str().into()),
        ]),
    }
}

/// What a request resolves with: a command's result, the state, the commands, or for save the
/// saved file's name.
fn answer(session: &mut Session, request: &Json, start: fn() -> Session) -> Result<Json, String> {
    let field = |name: &str| request.get(name).cloned().unwrap_or(Json::Null);
    match request.get("op").and_then(Json::as_str).unwrap_or_default() {
        "open" => session.run("open", &Json::object([("files", field("files"))])),
        "run" => {
            let command = request.get("command").and_then(Json::as_str);
            run(session, command.unwrap_or_default(), &field("args"), start)
        }
        "save" => session.run(
            "save",
            &Json::object([("path", field("path")), ("options", field("options"))]),
        ),
        "state" => Ok(session.state()),
        "commands" => Ok(session.commands().into_iter().collect()),
        op => Err(format!("{op} is not a request of the headless protocol.")),
    }
}

/// Runs `command`. app.restart is like closing and reopening the tool: after a crash the work is
/// left to recover.
fn run(
    session: &mut Session,
    command: &str,
    args: &Json,
    start: fn() -> Session,
) -> Result<Json, String> {
    if command != "app.restart" {
        return session.run(command, args);
    }
    if args.get("crash") != Some(&Json::Bool(true)) {
        recovery::close();
    }
    *session = start();
    Ok(Json::Null)
}
