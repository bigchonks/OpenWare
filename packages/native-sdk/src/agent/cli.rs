//! The command line: list and describe commands, run one, or run a list of steps.

use super::catalog::Catalog;
use super::session::Session;
use serde_json::{Value, json};
use std::io::{Read, Write};

/// Where a mode reads its input and writes what it has to say.
pub struct Io<'a> {
    pub input: &'a mut dyn Read,
    pub output: &'a mut dyn Write,
    pub errors: &'a mut dyn Write,
}

pub fn usage(name: &str) -> String {
    format!(
        "{name}                          opens the tool's window
{name} FILE...                  opens the files in the window
{name} commands [WORD...]       lists the commands, those with every word in their id or summary
{name} describe COMMAND...      a command's arguments and result
{name} run [--window] [--open FILE]... [--save FILE] [--option NAME=VALUE]... COMMAND [NAME=VALUE]... [COMMAND ...]
                                opens the files, runs the commands in order, prints each result as
                                JSON and saves; a NAME=VALUE belongs to the command before it;
                                --window works in the open window, when its preferences let agents in
{name} batch [--window] [FILE]  runs steps given as a JSON list, from FILE or standard input:
                                {{\"open\": [FILE...]}}  {{\"run\": COMMAND, \"args\": {{...}}}}
                                {{\"state\": true}} or {{\"state\": [KEY...]}}  {{\"save\": FILE, \"options\": {{...}}}}
                                and prints one line of JSON for each: {{\"ok\": true, \"result\": ...}}
{name} mcp [--headless] [--dir FOLDER]...
                                serves the Model Context Protocol on standard input and output, in the
                                open window when its preferences let agents in and in a session of its
                                own otherwise, or always with --headless; files are read and written
                                in the current folder and each FOLDER
{name} version                  the tool's version
A VALUE is read as JSON when it is JSON, such as 6, true or [0, 1], and as text otherwise.
An argument named files is a list of paths: files='[\"a.wav\", \"b.wav\"]'."
    )
}

/// `NAME=VALUE` as a name and a value: JSON when the value is JSON, text otherwise.
fn pair(given: &str) -> Result<(String, Value), String> {
    let (name, value) = given
        .split_once('=')
        .ok_or(format!("{given} is not NAME=VALUE"))?;
    let value = serde_json::from_str(value).unwrap_or_else(|_| json!(value));
    Ok((name.to_owned(), value))
}

/// What `run` was asked: the files to open, the commands with their arguments in the order
/// given, and where to save.
#[derive(Default)]
struct Asked {
    open: Vec<Value>,
    save: Option<String>,
    options: serde_json::Map<String, Value>,
    commands: Vec<(String, serde_json::Map<String, Value>)>,
}

fn asked(args: &[String]) -> Result<Asked, String> {
    let mut asked = Asked::default();
    let mut rest = args.iter();
    while let Some(arg) = rest.next() {
        let mut value = || rest.next().ok_or(format!("{arg} needs a value"));
        match arg.as_str() {
            "--open" => asked.open.push(json!(value()?)),
            "--save" => asked.save = Some(value()?.clone()),
            "--option" => {
                let (name, value) = pair(value()?)?;
                asked.options.insert(name, value);
            }
            // NAME=VALUE is an argument of the command before it; anything else is a command.
            _ if arg.contains('=') => {
                let (name, value) = pair(arg)?;
                let (_, args) = asked
                    .commands
                    .last_mut()
                    .ok_or(format!("{arg} comes before any command"))?;
                args.insert(name, value);
            }
            _ => asked.commands.push((arg.clone(), serde_json::Map::new())),
        }
    }
    Ok(asked)
}

pub fn run(session: &mut Session, args: &[String], io: &mut Io) -> Result<(), String> {
    let asked = asked(args)?;
    if asked.commands.is_empty() {
        return Err("run needs a command; `commands` lists them".to_owned());
    }
    if !asked.open.is_empty() {
        session.open(&Value::Array(asked.open))?;
    }
    for (command, args) in asked.commands {
        let result = session.run(&command, &Value::Object(args))?;
        if !result.is_null() {
            writeln!(io.output, "{result}").map_err(written)?;
        }
    }
    if let Some(path) = asked.save {
        session.save(&path, &Value::Object(asked.options))?;
    }
    Ok(())
}

/// Why a line could not be written, or nothing when the reader has gone, as `head` does once
/// it has what it wants: that is no problem of the tool's.
pub fn written(error: std::io::Error) -> String {
    match error.kind() {
        std::io::ErrorKind::BrokenPipe => String::new(),
        _ => error.to_string(),
    }
}

/// What is at a place in the state, for a path that leads past it.
fn holds(at: &Value) -> String {
    match at {
        Value::Array(list) => format!(". There is a list of {}, counted from 0", list.len()),
        Value::Object(held) => {
            let names: Vec<&str> = held.keys().take(60).map(String::as_str).collect();
            format!(". There are: {}", names.join(", "))
        }
        _ => String::new(),
    }
}

/// The part of the state `path` leads to: each key an object's member or a list's index.
pub fn part(state: &Value, path: &Value) -> Result<Value, String> {
    let keys = path.as_array().map_or(&[][..], Vec::as_slice);
    keys.iter().try_fold(state.clone(), |at, key| {
        let found = match key {
            Value::String(name) => at.get(name),
            Value::Number(index) => index.as_u64().and_then(|index| at.get(index as usize)),
            _ => None,
        };
        found
            .cloned()
            .ok_or_else(|| format!("The state has nothing at {key}{}", holds(&at)))
    })
}

/// One step of a batch: the one of open, run, state and save that it names.
pub fn step(session: &mut Session, step: &Value) -> Result<Value, String> {
    if let Some(files) = step.get("open") {
        return session.open(files);
    }
    if let Some(command) = step.get("run") {
        let command = command.as_str().ok_or("run names a command, as text")?;
        return session.run(command, step.get("args").unwrap_or(&Value::Null));
    }
    if let Some(path) = step.get("state") {
        return part(&session.state()?, path);
    }
    if let Some(path) = step.get("save") {
        let path = path.as_str().ok_or("save names a file, as text")?;
        return session.save(path, step.get("options").unwrap_or(&Value::Null));
    }
    Err("A step is one of open, run, state and save".to_owned())
}

/// Runs the steps and prints a line for each. It stops at the first step that meets a problem.
pub fn batch(session: &mut Session, args: &[String], io: &mut Io) -> Result<(), String> {
    let mut text = String::new();
    let read = match args.first() {
        Some(file) => std::fs::read_to_string(file).map(|read| text = read),
        None => io.input.read_to_string(&mut text).map(|_| ()),
    };
    read.map_err(|error| format!("The steps could not be read: {error}"))?;
    let steps: Value =
        serde_json::from_str(&text).map_err(|error| format!("The steps are not JSON: {error}"))?;
    let steps = steps.as_array().ok_or("The steps are a JSON list")?;
    for one in steps {
        let line = match step(session, one) {
            Ok(result) => json!({"ok": true, "result": result}),
            Err(problem) => json!({"ok": false, "problem": problem}),
        };
        writeln!(io.output, "{line}").map_err(written)?;
        if line["ok"] == false {
            return Err(format!("Stopped at the step {one}"));
        }
    }
    Ok(())
}

pub fn commands(
    catalog: &Catalog,
    session: &mut Session,
    words: &[String],
    io: &mut Io,
) -> Result<(), String> {
    // A build that cannot say what it implements is shown with all its spec lists.
    let implemented = session.commands().unwrap_or_default();
    let list = catalog.list(&implemented, &words.join(" "));
    writeln!(io.output, "{list}").map_err(written)
}

pub fn describe(catalog: &Catalog, ids: &[String], io: &mut Io) -> Result<(), String> {
    if ids.is_empty() {
        return Err("describe needs a command; `commands` lists them".to_owned());
    }
    for id in ids {
        let text = catalog
            .describe(id)
            .ok_or(format!("{id} is not a command; `commands` lists them"))?;
        writeln!(io.output, "{text}").map_err(written)?;
    }
    Ok(())
}
