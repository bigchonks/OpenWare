//! Label files (audio.label-files): File > Import > Labels, which reads label text and SubRip
//! files as new label tracks, and File > Export Other > Export Labels, which saves the labels of
//! every label track as label text, SubRip or WebVTT.

use crate::model::label_file;
use crate::model::project::{Project, Track};
use crate::model::session::Session;
use crate::shared::chosen_files::{files, files_argument, name_and_path, track_name};
use crate::shared::json::Json;
use crate::shared::text::translate;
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
    let text = std::fs::read(path).map(|bytes| String::from_utf8_lossy(&bytes).into_owned());
    let text = text.map_err(|_| format!("{name} cannot be read."))?;
    let mut track = Track::label_track(&track_name(name), rate);
    track.labels = Some(label_file::read(&text));
    Ok((name, track))
}

/// The system's dialog of `file` in the interface, then the import of the files chosen, or the
/// save of the labels to the file named. A problem shows as the project's alert.
pub fn choose_label_file(session: &mut Session, file: LabelFile) {
    let mut dialog = rfd::FileDialog::new();
    let kinds = match file {
        LabelFile::Import => &KINDS[..2],
        LabelFile::Export => &KINDS[..],
    };
    for (name, extension) in kinds {
        dialog = dialog.add_filter(translate(name), &[*extension]);
    }
    if file == LabelFile::Import {
        let dialog = dialog.set_title(t("Import Labels"));
        if let Some(paths) = dialog.pick_files() {
            let _ = session.run("file.import-labels", &files_argument(&paths));
        }
        return;
    }
    let dialog = dialog
        .set_title(t("Export Labels"))
        .set_file_name("labels.txt");
    if let Some(path) = dialog.save_file() {
        let name = path.file_name().map(|name| name.to_string_lossy());
        let name = ("name", name.unwrap_or_default().as_ref().into());
        let options = Json::object([("format", "labels".into()), name]);
        let path = ("path", path.to_string_lossy().as_ref().into());
        let _ = session.run("save", &Json::object([path, ("options", options)]));
    }
}
