//! The program's command line. Without a word it opens the app's window.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::str::FromStr;

use openware_native::text::{t, t_with};
use openware_native::updates::Channel;

use crate::bundle::{App, Bundle, Problem};
use crate::tile::Tile;
use crate::{app, program, window};

const USAGE: &str = "usage: <app> [FILE...]                  opens the app, with the files
       <app> version                    prints the app's version
       <app> icon FILE                  writes the app's icon: FILE.ico, or a PNG image
       <app> channel [stable|preview]   prints or sets the channel the app follows
       <app> updates [automatic|ask]    prints or sets how the app installs its updates";

fn say(text: &str) {
    let _ = writeln!(std::io::stdout(), "{text}");
}

fn complain(text: &str) {
    let _ = writeln!(std::io::stderr(), "{text}");
}

fn problem(found: &Problem) -> String {
    match found {
        Problem::NoApp => t("problem.app"),
        Problem::Damaged(reason) => t_with("problem.damaged", &[("reason", reason)]),
    }
}

/// Where the app keeps what it stores on this computer: its data, session, channel and size.
pub fn folder(app: &App) -> PathBuf {
    openware_native::agent::live::home(crate::ID).join(&app.id)
}

fn failed(text: &str) -> ExitCode {
    complain(text);
    ExitCode::FAILURE
}

fn channel(app: &App, named: Option<&str>) -> ExitCode {
    let folder = folder(app);
    let Some(named) = named else {
        say(program::kept_channel(&folder).as_str());
        return ExitCode::SUCCESS;
    };
    let Ok(channel) = Channel::from_str(named) else {
        complain(&t_with("problem.channel", &[("channel", &named)]));
        return ExitCode::from(2);
    };
    match program::keep_channel(&folder, channel) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => failed(&format!("{}: {error}", folder.display())),
    }
}

/// Says or keeps whether the app installs its updates by itself.
fn updates(app: &App, named: Option<&str>) -> ExitCode {
    let folder = folder(app);
    let Some(named) = named else {
        say(program::updates_word(program::kept_automatic(&folder)));
        return ExitCode::SUCCESS;
    };
    let Some(automatic) = program::updates_named(named) else {
        complain(USAGE);
        return ExitCode::from(2);
    };
    match program::keep_automatic(&folder, automatic) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => failed(&format!("{}: {error}", folder.display())),
    }
}

/// Runs the command line against the app the program carries.
fn with_app(words: &[&str], bundle: Bundle) -> ExitCode {
    let app = bundle.app().clone();
    match words {
        ["version"] => {
            say(&app.version);
            ExitCode::SUCCESS
        }
        ["icon", file] => match Tile::of(&bundle).and_then(|tile| tile.write(Path::new(file))) {
            Ok(()) => ExitCode::SUCCESS,
            Err(error) => failed(&format!("{file}: {error}")),
        },
        ["channel"] => channel(&app, None),
        ["channel", named] => channel(&app, Some(named)),
        ["updates"] => updates(&app, None),
        ["updates", named] => updates(&app, Some(named)),
        files => match app::open(bundle, given(files)) {
            Ok(()) => ExitCode::SUCCESS,
            Err(text) => {
                window::tell(&app.name, &text);
                failed(&text)
            }
        },
    }
}

/// The files the program was started with, as whole paths. One that is not there is left out:
/// the app opens all the same.
fn given(words: &[&str]) -> Vec<PathBuf> {
    let found = words.iter().map(std::fs::canonicalize);
    found
        .filter_map(Result::ok)
        .filter(|file| file.is_file())
        .collect()
}

const MODES: [&str; 5] = ["version", "help", "icon", "channel", "updates"];

/// A command line is one of the modes with its own words, or files for the app to open. A file
/// named as a mode is given with its folder, such as `./version`.
fn understood(words: &[&str]) -> bool {
    match words {
        ["version" | "help" | "channel" | "updates"] | ["icon" | "channel" | "updates", _] => true,
        [first, ..] if MODES.contains(first) => false,
        files => files.iter().all(|file| !file.starts_with('-')),
    }
}

pub fn run(args: Vec<String>) -> ExitCode {
    let words: Vec<&str> = args.iter().map(String::as_str).collect();
    if !understood(&words) {
        complain(USAGE);
        return ExitCode::from(2);
    }
    if words == ["help"] {
        say(USAGE);
        return ExitCode::SUCCESS;
    }
    match Bundle::of_this_program() {
        Ok(bundle) => with_app(&words, bundle),
        Err(found) => {
            let text = problem(&found);
            if !words.first().is_some_and(|word| MODES.contains(word)) {
                window::tell(&t("app.name"), &text);
            }
            failed(&text)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_command_line_is_a_mode_or_files_to_open() {
        for line in [
            "",
            "version",
            "help",
            "channel",
            "channel preview",
            "updates",
            "updates ask",
            "icon tile.png",
            "song.wav",
            "/music/a.wav b.mp3",
            "./version",
        ] {
            let words: Vec<&str> = line.split_whitespace().collect();
            assert!(understood(&words), "{line}");
        }
        for line in [
            "version now",
            "icon",
            "icon a b",
            "--app notes",
            "channel a b",
            "updates a b",
            "a.wav -x",
        ] {
            let words: Vec<&str> = line.split_whitespace().collect();
            assert!(!understood(&words), "{line}");
        }
    }

    #[test]
    fn only_files_that_are_there_are_given_to_the_app() {
        let folder =
            std::env::temp_dir().join(format!("openware-window-cli-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let song = folder.join("song.wav");
        std::fs::write(&song, b"RIFF").unwrap();
        let words = [
            song.to_str().unwrap(),
            "/no/such/file.wav",
            folder.to_str().unwrap(),
        ];
        assert_eq!(given(&words), [std::fs::canonicalize(&song).unwrap()]);
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_program_without_an_app_says_so() {
        openware_native::text::install(crate::ID, openware_native::catalogs!());
        assert_eq!(problem(&Problem::NoApp), t("problem.app"));
        let damaged = problem(&Problem::Damaged("it lists no files".to_owned()));
        assert!(damaged.contains("it lists no files"), "{damaged}");
    }
}
