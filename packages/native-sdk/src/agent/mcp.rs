//! The Model Context Protocol server: JSON-RPC 2.0, one message to a line, on standard input and
//! output. It offers a fixed set of tools over the session, whatever the tool's commands are, so
//! a tool with hundreds of commands does not fill an agent's context with them.

use super::catalog::Catalog;
use super::cli::{Io, part};
use super::session::Session;
use serde_json::{Value, json};
use std::io::{BufRead, BufReader};

/// The revisions of the protocol this server speaks, newest first. A client that asks for
/// another is answered with the newest.
const VERSIONS: [&str; 3] = ["2025-06-18", "2025-03-26", "2024-11-05"];

/// What a client is told when it works in a window the person has open.
const WINDOW: &str = " You are working in the window the person has open: what you do shows there at once and can be undone there, and screenshot shows you the window.";

/// The most text a tool call returns: more would crowd out the rest of an agent's context.
const MOST_TEXT: usize = 20_000;

/// A longer list of commands has their ids alone.
const MOST_LISTED: usize = 8_000;

fn tools(catalog: &Catalog, window: bool) -> Value {
    let object = |properties: Value, required: Value| json!({"type": "object", "properties": properties, "required": required});
    let save = format!(
        "Saves or exports the document to a file, as the tool's Save and Export do. Options:\n{}",
        catalog.save_text()
    );
    let mut tools = json!([
        {
            "name": "commands",
            "description": "Lists the tool's commands, one to a line: the id, then what it does. Give words to list only the commands with every one of them in their id or summary. A long list has the ids alone, by area.",
            "inputSchema": object(json!({"search": {"type": "string", "description": "Words to look for, such as fade or export"}}), json!([])),
        },
        {
            "name": "describe",
            "description": "Describes commands in full: what each does, its arguments with their defaults, ranges and options, and what it resolves with. Call it before running a command for the first time.",
            "inputSchema": object(json!({"commands": {"type": "array", "items": {"type": "string"}, "description": "Command ids, such as effect.amplify"}}), json!(["commands"])),
        },
        {
            "name": "open",
            "description": "Opens files in the tool, as its Open does.",
            "inputSchema": object(json!({"files": {"type": "array", "items": {"type": "string"}, "description": "File paths"}}), json!(["files"])),
        },
        {
            "name": "run",
            "description": "Runs one command on the open document and returns its result. A command that cannot run now answers with the problem a person would be shown, and changes nothing.",
            "inputSchema": object(json!({
                "command": {"type": "string", "description": "A command id from commands"},
                "args": {"type": "object", "description": "The command's arguments by name, as describe lists them. An argument named files is a list of file paths."},
            }), json!(["command"])),
        },
        {
            "name": "state",
            "description": "Returns the tool's state as JSON: the document and what is selected, playing or disabled. Give a path to return one part, such as [\"tracks\", 0].",
            "inputSchema": object(json!({"path": {"type": "array", "items": {"type": ["string", "integer"]}, "description": "Keys and list indices leading to the part wanted"}}), json!([])),
        },
        {
            "name": "save",
            "description": save,
            "inputSchema": object(json!({
                "path": {"type": "string", "description": "The file to write"},
                "options": {"type": "object", "description": "Save options by name"},
            }), json!(["path"])),
        },
    ]);
    if window && let Some(list) = tools.as_array_mut() {
        list.push(json!({
            "name": "screenshot",
            "description": "Returns a picture of the tool's window as the person sees it now.",
            "inputSchema": object(json!({}), json!([])),
        }));
    }
    tools
}

fn shown(value: &Value) -> Result<String, String> {
    let text = match value {
        Value::Null => "Done.".to_owned(),
        Value::String(text) => text.clone(),
        value => serde_json::to_string_pretty(value).map_err(|error| error.to_string())?,
    };
    if text.len() > MOST_TEXT {
        return Err(format!(
            "The answer is {} characters long. Ask for a part of it: state takes a path, and commands takes words to search for.",
            text.len()
        ));
    }
    Ok(text)
}

/// A tool call's answer as the content an MCP client takes: text, or for a picture an image.
fn call(
    catalog: &Catalog,
    session: &mut Session,
    name: &str,
    given: &Value,
) -> Result<Value, String> {
    if name == "screenshot" {
        let picture = session.screenshot()?;
        return Ok(json!({"type": "image", "data": picture, "mimeType": "image/png"}));
    }
    said(catalog, session, name, given).map(|text| json!({"type": "text", "text": text}))
}

fn said(
    catalog: &Catalog,
    session: &mut Session,
    name: &str,
    given: &Value,
) -> Result<String, String> {
    match name {
        "commands" => {
            let implemented = session.commands().unwrap_or_default();
            let search = given["search"].as_str().unwrap_or_default();
            Ok(catalog.listed(&implemented, search, MOST_LISTED))
        }
        "describe" => {
            let ids = given["commands"]
                .as_array()
                .ok_or("commands is a list of command ids")?;
            let ids: Vec<&str> = ids.iter().filter_map(Value::as_str).collect();
            catalog.describe_all(&session.commands().unwrap_or_default(), &ids)
        }
        "open" => shown(&session.open(&given["files"])?),
        "run" => {
            let command = given["command"].as_str().ok_or("command is a command id")?;
            let ran = session.run(command, &given["args"]).map_err(|problem| {
                let implemented = session.commands().unwrap_or_default();
                catalog.helped(&implemented, command, &problem)
            })?;
            let text = shown(&ran)?;
            Ok(match catalog.ignored(command, &given["args"]) {
                Some(note) => format!("{text}\n{note}"),
                None => text,
            })
        }
        "state" => shown(&part(&session.state()?, &given["path"])?),
        "save" => {
            let path = given["path"].as_str().ok_or("path is the file to write")?;
            let name = session.save(path, &given["options"])?;
            Ok(format!(
                "Saved {path} ({})",
                name.as_str().unwrap_or_default()
            ))
        }
        other => Err(format!("{other} is not a tool of this server")),
    }
}

/// The result of one request, or the JSON-RPC error it meets.
fn result(
    (name, catalog): (&str, &Catalog),
    session: &mut Session,
    request: &Value,
) -> Result<Value, (i64, String)> {
    let params = &request["params"];
    match request["method"].as_str().unwrap_or_default() {
        "initialize" => {
            let asked = params["protocolVersion"].as_str().unwrap_or_default();
            let version = VERSIONS
                .iter()
                .find(|known| **known == asked)
                .unwrap_or(&VERSIONS[0]);
            Ok(json!({
                "protocolVersion": version,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": name, "version": crate::version()},
                "instructions": format!(
                    "{} Every action of the tool is a command. Find one with commands, read its arguments with describe, open files with open, run commands with run, read the document with state and write it with save.{}",
                    catalog.about(),
                    if session.is_window() { WINDOW } else { "" }
                ),
            }))
        }
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({"tools": tools(catalog, session.is_window())})),
        "tools/call" => {
            let tool = params["name"].as_str().unwrap_or_default();
            let (content, failed) = match call(catalog, session, tool, &params["arguments"]) {
                Ok(content) => (content, false),
                Err(problem) => (json!({"type": "text", "text": problem}), true),
            };
            Ok(json!({"content": [content], "isError": failed}))
        }
        method => Err((-32601, format!("{method} is not a method of this server"))),
    }
}

/// Serves requests until the input ends. A notification, which has no id, gets no answer.
pub fn serve(tool: (&str, &Catalog), session: &mut Session, io: &mut Io) -> Result<(), String> {
    for line in BufReader::new(&mut *io.input).lines() {
        let line = line.map_err(|error| error.to_string())?;
        if line.trim().is_empty() {
            continue;
        }
        let response = match serde_json::from_str::<Value>(&line) {
            Err(_) => {
                json!({"jsonrpc": "2.0", "id": null, "error": {"code": -32700, "message": "The line is not JSON"}})
            }
            Ok(request) if request.get("id").is_none() => continue,
            Ok(request) => match result(tool, session, &request) {
                Ok(result) => json!({"jsonrpc": "2.0", "id": request["id"], "result": result}),
                Err((code, message)) => {
                    json!({"jsonrpc": "2.0", "id": request["id"], "error": {"code": code, "message": message}})
                }
            },
        };
        writeln!(io.output, "{response}").map_err(super::cli::written)?;
        io.output.flush().map_err(super::cli::written)?;
    }
    Ok(())
}
