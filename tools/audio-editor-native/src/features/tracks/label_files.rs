//! Label files (audio.label-files): File > Import > Labels, which reads label text and SubRip
//! files as new label tracks, and File > Export Other > Export Labels, which saves the labels of
//! every label track as label text, SubRip or WebVTT.

use crate::model::label_file;
use crate::model::project::{Project, Track};
use crate::model::session::Session;
use crate::shared::chosen_files::{files, files_argument, name_and_path};
use crate::shared::chosen_files::{picked_file, track_name};
use crate::shared::json::Json;
use crate::shared::text::translate;
use openware_native::files::{self as disk, Ask};
use openware_native::text::t;

/// The system's file dialog a File menu item of label files opens.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum LabelFile {
    /// File > Import > Labels: an open dialog for label files.
    Import,
    /// File > Export Other > Export Labels: a save dialog for the labels.
    Export,
}

/// The kinds of label file the dialogs offer, with their extensions.
const KINDS: [(&str, &str); 3] = [
    ("Text files", "txt"),
    ("SubRip text files", "srt"),
    ("WebVTT files", "vtt"),
];

/// Imports each label file as a new label track below the others, named after the file, each a
/// step of the history. A file that cannot be read is a problem naming it, and then nothing is
/// imported.
pub(super) fn import_labels(project: &mut Project, args: &Json) -> Result<Json, String> {
    let tracks = files(args)
        .iter()
        .map(|file| label_track(file, project.rate))
        .collect::<Result<Vec<_>, String>>()?;
    for (file, track) in tracks {
        project.add_track(track);
        project.push_step("Import", format!("Imported labels from {file}"));
    }
    Ok(Json::Null)
}

/// The name of a label file and the label track it makes at `rate`.
fn label_track(file: &Json, rate: u32) -> Result<(&str, Track), String> {
    let (name, path) = name_and_path(file);
    let text = disk::read(path).map(|bytes| String::from_utf8_lossy(&bytes).into_owned());
    let text = text.map_err(|_| format!("{name} cannot be read."))?;
    let mut track = Track::label_track(&track_name(name), rate);
    track.labels = Some(label_file::read(&text));
    Ok((name, track))
}

/// The dialogs of the items, by the names they are kept under.
const IMPORT: &str = "file.import-labels";
const EXPORT: &str = "file.export-labels";

/// Opens the system's dialog of `file`, whose answer [`take_chosen_labels`] takes.
pub fn choose_label_file(file: LabelFile) {
    let (title, kinds) = match file {
        LabelFile::Import => (t("Import Labels"), &KINDS[..2]),
        LabelFile::Export => (t("Export Labels"), &KINDS[..]),
    };
    let kind = |ask: Ask, (name, extension): &(&str, &str)| ask.kind(translate(name), &[extension]);
    let ask = kinds.iter().fold(Ask::new(title), kind);
    match file {
        LabelFile::Import => disk::ask(IMPORT, disk::open(&ask.several())),
        LabelFile::Export => disk::ask(EXPORT, disk::save(&ask.named("labels.txt"))),
    }
}

/// Imports the label files chosen since the last frame, and saves the labels to the file named. A
/// problem shows as the project's alert.
pub fn take_chosen_labels(session: &mut Session) {
    if let Some(paths) = disk::picked(IMPORT) {
        let _ = session.run("file.import-labels", &files_argument(&paths));
    }
    if let Some(path) = picked_file(EXPORT) {
        let name = path.file_name().map(|name| name.to_string_lossy());
        let name = ("name", name.unwrap_or_default().as_ref().into());
        let options = Json::object([("format", "labels".into()), name]);
        let path = ("path", path.to_string_lossy().as_ref().into());
        let _ = session.run("save", &Json::object([path, ("options", options)]));
    }
}
