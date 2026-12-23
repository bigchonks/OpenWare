//! How the installed editor starts: its command line and MCP server, its one window, and the files,
//! setup and command log it is started with.

use super::{new_session, show};
use crate::features::{agents, devices, workspace};
use crate::model::session::{Log, Session};
use crate::model::tool::TOOL;
use crate::shared::json::Json;
use eframe::egui::Context;
use openware_native::{files, single};
use std::process::ExitCode;
use std::{env, path::PathBuf};

/// Runs the mode the arguments name, such as `commands` or `mcp`, or else the window. A window of
/// the editor that is open already takes the files and comes to the front instead.
pub fn launch() -> Result<ExitCode, String> {
    let args: Vec<String> = env::args().skip(1).collect();
    if let Some(code) = agents::run(&args, session) {
        return Ok(ExitCode::from(code));
    }
    if let Some(window) = single::window(TOOL, &given_files()) {
        let session = start();
        show(move || session, Window(window))?;
    }
    Ok(ExitCode::SUCCESS)
}

/// The editor's one window, as later starts of the editor reach it.
pub(super) struct Window(single::Window);

impl Window {
    /// The files a later start hands the window, once each; the window then comes to the front.
    pub(super) fn asked(&self, context: &Context) -> Option<Vec<PathBuf>> {
        self.0.asked(context)
    }
}

/// The files named on the command line, each as a whole path, which another window of the
/// editor that is open already can read as well.
fn given_files() -> Vec<PathBuf> {
    let whole = |file: PathBuf| std::path::absolute(&file).unwrap_or(file);
    env::args_os()
        .skip(1)
        .map(PathBuf::from)
        .map(whole)
        .collect()
}

/// The interface's session, as [session] makes it, with the files named on the command line open
/// and then the commands in OPENWARE_SETUP run that this build implements.
fn start() -> Session {
    let mut session = session();
    let files = given_files();
    if !files.is_empty() {
        let _ = session.run("open", &workspace::files_argument(&files));
    }
    let setup = env::var("OPENWARE_SETUP").map_or(Json::Null, |setup| {
        Json::parse(&setup).unwrap_or(Json::Null)
    });
    for step in setup.as_array() {
        let command = step.get("command").and_then(Json::as_str);
        if let Some(command) = command.filter(|command| session.implements(command)) {
            let _ = session.run(command, step.get("args").unwrap_or(&Json::Null));
        }
    }
    session
}

/// The session the window uses before it opens anything: it records each command run in the file
/// OPENWARE_COMMAND_LOG names and plays and records on the system's audio devices.
pub(super) fn session() -> Session {
    let log = env::var_os("OPENWARE_COMMAND_LOG").map(|path| log(PathBuf::from(path)));
    let mut session = new_session(log);
    session.devices = devices::system();
    session
}

/// Adds the id of each command run to the file at `path`, a line each.
fn log(path: PathBuf) -> Log {
    Box::new(move |id| {
        if let Err(error) = files::append(&path, format!("{id}\n").as_bytes()) {
            eprintln!("The command log cannot be written: {error}");
        }
    })
}
