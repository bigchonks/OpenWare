//! The command line: list the apps, install, update, remove and open them, without the window.

use std::io::Write;

use serde_json::{Value, json};
use suite_native::text::{t, t_with};
use suite_native::updates::Channel;

use crate::model::folders::Folders;
use crate::model::rows::{Row, Standing};
use crate::model::session::Session;

const MODES: [&str; 6] = ["list", "install", "update", "uninstall", "open", "version"];

pub fn usage(name: &str) -> String {
    format!(
        "{name}                          opens the Suite app's window
{name} list                     lists every app and where it stands on this computer
{name} install APP...           installs each app, or updates it when it is installed
{name} update [APP...]          updates each app, or every installed app when none is named
{name} uninstall APP...         removes each app
{name} open APP                 starts an installed app, or opens a browser app in the browser
{name} version                  the Suite app's version
An APP is an app's id, as list shows it. Options, before or after the APPs:
  --json                        prints one JSON document in place of text
  --channel stable|preview      follows that channel for this run"
    )
}

/// What the arguments ask for.
#[derive(Debug, PartialEq, Eq)]
struct Asked {
    mode: String,
    apps: Vec<String>,
    json: bool,
    channel: Option<Channel>,
}

fn asked(args: &[String]) -> Result<Asked, String> {
    let (mode, rest) = args.split_first().ok_or_else(|| t("cli.no-mode"))?;
    let mut asked = Asked {
        mode: mode.clone(),
        apps: Vec::new(),
        json: false,
        channel: None,
    };
    let mut rest = rest.iter();
    while let Some(arg) = rest.next() {
        match arg.as_str() {
            "--json" => asked.json = true,
            "--channel" => {
                let named = rest.next().map(String::as_str).unwrap_or_default();
                let channel = named
                    .parse()
                    .map_err(|_| t_with("cli.channel", &[("name", &named)]))?;
                asked.channel = Some(channel);
            }
            option if option.starts_with('-') => {
                return Err(t_with("cli.option", &[("name", &option)]));
            }
            app => asked.apps.push(app.to_owned()),
        }
    }
    let needs_app = matches!(asked.mode.as_str(), "install" | "uninstall" | "open");
    let one_app = asked.mode == "open" && asked.apps.len() != 1;
    if (needs_app && asked.apps.is_empty()) || one_app {
        return Err(t_with("cli.no-app", &[("mode", &asked.mode)]));
    }
    Ok(asked)
}

/// Whether the arguments name a mode of the command line. Anything else opens the window.
pub fn wanted(args: &[String]) -> bool {
    let first = args.first().map(String::as_str).unwrap_or_default();
    MODES.contains(&first) || matches!(first, "help" | "--help" | "-h" | "--version")
}

fn listed(row: &Row, session: &Session) -> Value {
    let file = session.folders().app_file(&row.id);
    json!({
        "id": row.id,
        "name": row.name,
        "kind": if row.standing == Standing::Browser { "browser" } else { "desktop" },
        "state": row.standing.as_str(),
        "installed": row.installed,
        "version": row.version,
        "size": row.size,
        "file": row.standing.on_disk().then(|| file.to_string_lossy().into_owned()),
    })
}

fn line(row: &Row) -> String {
    let state = t(&format!("cli.state.{}", row.standing.as_str()));
    let version = row
        .installed
        .as_deref()
        .or(row.version.as_deref())
        .unwrap_or("-");
    format!("{:<28} {:<12} {:<14} {}", row.id, version, state, row.name)
}

/// One app's outcome, as text and as JSON.
struct Outcome {
    id: String,
    result: Result<Option<String>, String>,
}

impl Outcome {
    fn json(&self) -> Value {
        match &self.result {
            Ok(version) => json!({"id": self.id, "ok": true, "version": version}),
            Err(problem) => json!({"id": self.id, "ok": false, "problem": problem}),
        }
    }

    fn text(&self, mode: &str) -> String {
        match &self.result {
            Ok(version) => {
                let version = version.as_deref().unwrap_or_default();
                t_with(
                    &format!("cli.done.{mode}"),
                    &[("id", &self.id), ("version", &version)],
                )
            }
            Err(problem) => format!("{}: {problem}", self.id),
        }
    }
}

fn act(session: &Session, mode: &str, id: &str) -> Outcome {
    let result = match mode {
        "uninstall" => session.uninstall(id).map(|()| None),
        "open" => session.start(id).map(|()| None),
        _ => session.install(id).map(Some),
    };
    Outcome {
        id: id.to_owned(),
        result,
    }
}

/// Runs the mode the arguments name and returns the exit code: 0 when everything asked for was
/// done, 1 when something was not, 2 when the arguments make no sense.
fn run_mode(asked: &Asked, session: &Session, out: &mut dyn Write) -> std::io::Result<u8> {
    if let Some(channel) = asked.channel {
        session.follow(channel);
    }
    // Opening and removing an installed app need no answer from the platform.
    let offline_ok = matches!(asked.mode.as_str(), "uninstall" | "open");
    if let Err(problem) = session.refresh()
        && !offline_ok
    {
        if asked.json {
            writeln!(out, "{}", json!({"ok": false, "problem": problem}))?;
        } else {
            writeln!(out, "{problem}")?;
        }
        return Ok(1);
    }
    let view = session.view();
    if asked.mode == "list" {
        if asked.json {
            let apps: Vec<Value> = view.rows.iter().map(|row| listed(row, session)).collect();
            let channel = view.preferences.channel.as_str();
            writeln!(out, "{}", json!({"channel": channel, "apps": apps}))?;
        } else {
            for row in view.rows.iter() {
                writeln!(out, "{}", line(row).trim_end())?;
            }
        }
        return Ok(0);
    }
    let outdated = || {
        view.rows
            .iter()
            .filter(|row| row.standing == Standing::Outdated)
    };
    let apps: Vec<String> = match (asked.mode.as_str(), asked.apps.is_empty()) {
        ("update", true) => outdated().map(|row| row.id.clone()).collect(),
        _ => asked.apps.clone(),
    };
    let outcomes: Vec<Outcome> = apps
        .iter()
        .map(|id| act(session, &asked.mode, id))
        .collect();
    if asked.json {
        let results: Vec<Value> = outcomes.iter().map(Outcome::json).collect();
        writeln!(out, "{}", json!({"results": results}))?;
    } else if outcomes.is_empty() {
        writeln!(out, "{}", t("cli.nothing"))?;
    } else {
        for outcome in &outcomes {
            writeln!(out, "{}", outcome.text(&asked.mode))?;
        }
    }
    Ok(u8::from(
        outcomes.iter().any(|outcome| outcome.result.is_err()),
    ))
}

/// Runs the command line when the arguments name one of its modes, and returns the exit code.
/// `None` when they name none: the program then opens its window.
pub fn run(args: &[String], out: &mut dyn Write, errors: &mut dyn Write) -> Option<u8> {
    if !wanted(args) {
        return None;
    }
    let name = "suite";
    let first = args.first().map(String::as_str).unwrap_or_default();
    let code = match first {
        "help" | "--help" | "-h" => writeln!(out, "{}", usage(name)).map(|()| 0),
        "version" | "--version" => writeln!(out, "{}", suite_native::version()).map(|()| 0),
        _ => match asked(args) {
            Ok(asked) => {
                let session = Session::open(Folders::of_person(), || {});
                run_mode(&asked, &session, out)
            }
            Err(problem) => writeln!(errors, "{problem}\n{}", usage(name)).map(|()| 2),
        },
    };
    // A pipe that was closed is no reason to report more.
    Some(code.unwrap_or(1))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(words: &[&str]) -> Vec<String> {
        words.iter().map(|word| (*word).to_owned()).collect()
    }

    #[test]
    fn only_a_mode_s_name_asks_for_the_command_line() {
        for words in [&["list"][..], &["install", "x"], &["--help"], &["version"]] {
            assert!(wanted(&args(words)), "{words:?}");
        }
        for words in [&[][..], &["song.wav"], &["--json"], &["List"]] {
            assert!(!wanted(&args(words)), "{words:?}");
        }
    }

    #[test]
    fn options_are_read_before_and_after_the_apps() {
        let read = asked(&args(&[
            "install",
            "--json",
            "wave",
            "--channel",
            "preview",
            "pdf",
        ]))
        .unwrap();
        assert_eq!(read.apps, ["wave", "pdf"]);
        assert!(read.json);
        assert_eq!(read.channel, Some(Channel::Preview));
        assert_eq!(
            asked(&args(&["update"])).unwrap().apps,
            Vec::<String>::new()
        );
    }

    #[test]
    fn arguments_that_make_no_sense_are_a_problem() {
        for words in [
            &["install"][..],
            &["uninstall", "--json"],
            &["open"],
            &["open", "a", "b"],
            &["list", "--channel", "beta"],
            &["list", "--channel"],
            &["list", "--fast"],
        ] {
            assert!(asked(&args(words)).is_err(), "{words:?}");
        }
    }

    #[test]
    fn help_and_the_version_need_no_platform() {
        let (mut out, mut errors) = (Vec::new(), Vec::new());
        assert_eq!(run(&args(&["version"]), &mut out, &mut errors), Some(0));
        assert_eq!(
            String::from_utf8(out).unwrap().trim(),
            suite_native::version()
        );
        let mut out = Vec::new();
        assert_eq!(run(&args(&["help"]), &mut out, &mut errors), Some(0));
        assert!(
            String::from_utf8(out)
                .unwrap()
                .contains("suite install APP...")
        );
        let mut out = Vec::new();
        assert_eq!(run(&args(&["install"]), &mut out, &mut errors), Some(2));
        assert!(out.is_empty() && !errors.is_empty());
        assert_eq!(run(&args(&[]), &mut out, &mut errors), None);
    }
}
