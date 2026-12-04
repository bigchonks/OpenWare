//! A tool's command line and its Model Context Protocol server, so that a script or an AI agent
//! uses the tool as a person does, without its window: every command of the spec, the document's
//! state and saving. A tool gives this module two things, the catalog its spec is written to
//! (product/agents/<project>.json) and a way to answer one request of the headless line
//! protocol, and calls [`run`] first thing in `main`. See docs/agents.md.

mod catalog;
mod cli;
pub mod live;
mod mcp;
mod picture;
mod session;
#[cfg(test)]
mod tests;

pub use live::Live;
pub use session::Answer;

use catalog::Catalog;
use cli::Io;
use session::Session;
use std::path::PathBuf;

/// The first argument of each mode. Anything else is for the tool's window, such as a file.
const MODES: [&str; 9] = [
    "commands",
    "describe",
    "run",
    "batch",
    "mcp",
    "version",
    "help",
    "--help",
    "--version",
];

/// Whether the arguments, the program's own name left out, ask for a mode of this module.
pub fn wanted(args: &[String]) -> bool {
    args.first()
        .is_some_and(|first| MODES.contains(&first.as_str()))
}

/// The folders an MCP server may use: the current one and each `--dir`.
fn folders(args: &[String]) -> Result<Vec<PathBuf>, String> {
    let mut folders = vec![std::env::current_dir().map_err(|error| error.to_string())?];
    let mut rest = args.iter();
    while let Some(arg) = rest.next() {
        match (arg.as_str(), rest.next()) {
            ("--dir", Some(folder)) => folders.push(PathBuf::from(folder)),
            _ => return Err(format!("mcp takes --dir FOLDER, not {arg}")),
        }
    }
    Ok(folders)
}

/// `args` without `flag`, and whether it was among them.
fn without(args: &[String], flag: &str) -> (Vec<String>, bool) {
    let rest: Vec<String> = args.iter().filter(|arg| *arg != flag).cloned().collect();
    let found = rest.len() != args.len();
    (rest, found)
}

const NO_WINDOW: &str =
    "No open window lets agents in. Open the tool and switch agents on in its preferences.";

fn mode(
    (name, catalog): (&str, &Catalog),
    args: &[String],
    answer: Answer,
    io: &mut Io,
) -> Result<(), String> {
    let (first, rest) = args.split_first().ok_or("No mode was given")?;
    let print = |io: &mut Io, text: &str| writeln!(io.output, "{text}").map_err(cli::written);
    match first.as_str() {
        "commands" => cli::commands(catalog, &mut Session::new(answer), rest, io),
        "describe" => cli::describe(catalog, rest, io),
        "run" | "batch" => {
            // --window works in the window the person has open, not in a session of its own.
            let (rest, window) = without(rest, "--window");
            let mut remote = match window {
                true => Some(live::connect(name).ok_or(NO_WINDOW)?),
                false => None,
            };
            let mut ask = |line: &str| match remote.as_mut() {
                Some(remote) => remote.ask(line),
                None => String::new(),
            };
            let mut session = match window {
                true => Session::new(&mut ask).in_window(),
                false => Session::new(answer),
            };
            match first.as_str() {
                "run" => cli::run(&mut session, &rest, io),
                _ => cli::batch(&mut session, &rest, io),
            }
        }
        "mcp" => {
            // The open window when the person lets agents in, unless --headless asks for a
            // session of the server's own.
            let (rest, headless) = without(rest, "--headless");
            let folders = folders(&rest)?;
            let window = if headless { None } else { live::connect(name) };
            match window {
                Some(mut remote) => {
                    let mut ask = |line: &str| remote.ask(line);
                    let mut session = Session::new(&mut ask).within(folders).in_window();
                    mcp::serve((name, catalog), &mut session, io)
                }
                None => {
                    let mut session = Session::new(answer).within(folders);
                    mcp::serve((name, catalog), &mut session, io)
                }
            }
        }
        "version" | "--version" => print(io, crate::version()),
        _ => print(io, &cli::usage(name)),
    }
}

/// Serves the mode `args` ask for, reading and writing through `io`, and returns the exit code.
/// `None` when the arguments ask for none: the tool then opens its window.
pub fn serve(
    name: &str,
    catalog: &str,
    args: &[String],
    answer: Answer,
    io: &mut Io,
) -> Option<u8> {
    if !wanted(args) {
        return None;
    }
    let catalog = Catalog::parse(catalog);
    match mode((name, &catalog), args, answer, io) {
        Ok(()) => Some(0),
        // The reader has gone: there is nobody left to tell.
        Err(problem) if problem.is_empty() => Some(0),
        Err(problem) => {
            // Nothing more can be done when the problem itself cannot be written.
            let _ = writeln!(io.errors, "{problem}");
            Some(1)
        }
    }
}

/// [`serve`] on the program's own standard input, output and error. `name` is the tool's name as
/// its command line shows it, `catalog` the text of product/agents/<project>.json, `args` the
/// program's arguments without its own name, and `answer` the tool's answer to one request of
/// the headless line protocol.
///
/// ```ignore
/// let args: Vec<String> = std::env::args().skip(1).collect();
/// if let Some(code) = openware_native::agent::run("audio-editor", CATALOG, &args, &mut answer) {
///     return std::process::ExitCode::from(code);
/// }
/// ```
pub fn run(name: &str, catalog: &str, args: &[String], answer: Answer) -> Option<u8> {
    let (mut input, mut output) = (std::io::stdin().lock(), std::io::stdout().lock());
    let mut errors = std::io::stderr().lock();
    let mut io = Io {
        input: &mut input,
        output: &mut output,
        errors: &mut errors,
    };
    serve(name, catalog, args, answer, &mut io)
}
