//! Importing audio into the project as tracks and clips on the timeline (audio.workspace), from
//! any kind of audio file the editor reads (audio.import-formats).
//! Headerless data imports in raw.rs (audio.raw-import).

mod aiff;
mod compressed;
mod formats;
#[cfg(test)]
mod formats_tests;
mod raw;
#[cfg(test)]
mod tests;

use crate::model::project::{Project, Track};
use crate::model::session::{Command, Session};
pub use crate::shared::chosen_files::files_argument;
use crate::shared::chosen_files::{file_dialog, files, name_and_path, track_name};
use crate::shared::json::Json;
use crate::shared::text::translate;
use openware_native::{files as disk, text::t};
pub use raw::{choose_raw, choose_sample_data, import_dialogs, importing};

/// File > Open with audio files, and File > Import > Audio.
/// Also File > Import > Raw Data and Tools > Sample Data Import.
pub const COMMANDS: [Command; 4] = [
    Command::new("open", open),
    Command::new("file.import-audio", import_audio),
    Command::new("file.import-raw", raw::import_raw),
    Command::new("tools.sample-data-import", raw::import_sample_data),
];

/// The extension of a project file's name.
const PROJECT_EXTENSION: &str = "audioproj";

/// Opens a project file as it was saved, or audio files as a new project with a track for each,
/// replacing the project.
fn open(project: &mut Project, args: &Json) -> Result<Json, String> {
    if let Some(opened) = files(args).first().and_then(read_project) {
        *project = opened;
        return Ok(Json::Null);
    }
    let tracks = read_files(args)?;
    *project = Project::default();
    add_tracks(project, tracks)
}

/// Imports each file as a new track below the others, starting at 0 s, in the order given. A file
/// that cannot be read is a problem naming it, and then nothing is imported.
fn import_audio(project: &mut Project, args: &Json) -> Result<Json, String> {
    let tracks = read_files(args)?;
    add_tracks(project, tracks)
}

/// Adds each file's track below the others with the default waveform scale, each a step of the
/// history.
fn add_tracks(project: &mut Project, tracks: Vec<(&str, Track)>) -> Result<Json, String> {
    for (file, mut track) in tracks {
        track.scale = project.default_scale();
        project.add_track(track);
        project.push_step("Import", format!("Imported {file}"));
    }
    Ok(Json::Null)
}

/// The project a project file holds, named after the file; None for a file of another kind.
fn read_project(file: &Json) -> Option<Project> {
    let (name, path) = name_and_path(file);
    let mut project = Project::from_file(&disk::read(path).ok()?)?;
    (project.name, project.path) = (track_name(name), Some(path.to_string()));
    Some(project)
}

/// The name and track of each file of the `files` argument.
fn read_files(args: &Json) -> Result<Vec<(&str, Track)>, String> {
    files(args).iter().map(read_file).collect()
}

fn read_file(file: &Json) -> Result<(&str, Track), String> {
    let (name, path) = name_and_path(file);
    let audio = disk::read(path)
        .ok()
        .and_then(|bytes| formats::read(&bytes));
    let audio = audio.ok_or_else(|| format!("{name} is not a readable audio file."))?;
    Ok((
        name,
        Track::new(&track_name(name), audio.rate, audio.channels),
    ))
}

/// The command each file dialog here is for, whose id the dialog is kept under.
const CHOOSING: [&str; 2] = ["file.import-audio", "open"];

/// File > Import > Audio in the interface: the system's file dialog on the Import folder of
/// Preferences. [`take_chosen`] then imports the files.
pub fn choose_and_import(session: &mut Session) {
    let title = t("Import Audio");
    choose(session, (&title, "importFolder"), CHOOSING[0], &[]);
}

/// Whether `file` is named as a project file, which opens as a project and is not imported.
pub fn is_project(file: &std::path::Path) -> bool {
    let extension = file.extension().and_then(|extension| extension.to_str());
    extension.is_some_and(|extension| extension.eq_ignore_ascii_case(PROJECT_EXTENSION))
}

/// File > Open in the interface: the system's file dialog on the Open folder of Preferences.
/// [`take_chosen`] then opens the project file or audio files.
pub fn choose_and_open(session: &mut Session) {
    let other = [PROJECT_EXTENSION];
    choose(session, (&t("Open"), "openFolder"), CHOOSING[1], &other);
}

/// Imports or opens the files chosen in the dialogs of File > Import > Audio and File > Open since
/// the last frame. A problem shows as the project's alert.
pub fn take_chosen(session: &mut Session) {
    for command in CHOOSING {
        if let Some(paths) = disk::picked(command) {
            let _ = session.run(command, &files_argument(&paths));
        }
    }
}

/// The system's file dialog titled `title`, on the folder of Preferences `folder` names,
/// offering every kind of audio file and files with `other` extensions, for `command`.
fn choose(session: &Session, (title, folder): (&str, &str), command: &'static str, other: &[&str]) {
    let audio = formats::FILTERS
        .iter()
        .flat_map(|(_, extensions)| *extensions);
    let supported: Vec<&str> = audio.chain(other).copied().collect();
    let folder = session.project.preferences.folder(folder);
    let all = t("All supported files");
    let mut dialog = file_dialog(title, folder).kind(all, &formats::cased(&supported));
    for (name, extensions) in formats::FILTERS {
        dialog = dialog.kind(translate(name), &formats::cased(extensions));
    }
    let dialog = dialog.any(t("All files")).several();
    disk::ask(command, disk::open(&dialog));
}
