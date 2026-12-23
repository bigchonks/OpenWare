//! The system's file dialogs of MIDI files: File > Import > MIDI and File > Export Other > Export
//! MIDI.

use crate::model::session::Session;
use crate::shared::chosen_files::{files_argument, picked_file};
use crate::shared::json::Json;
use openware_native::files::{self, Ask};
use openware_native::text::t;

/// The system's file dialog a File menu item of MIDI files opens.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum MidiFile {
    /// File > Import > MIDI: an open dialog for MIDI files.
    Import,
    /// File > Export Other > Export MIDI: a save dialog for the note tracks.
    Export,
}

/// The extensions of MIDI files.
const EXTENSIONS: [&str; 2] = ["mid", "midi"];

/// The dialogs of the items, by the names they are kept under.
const IMPORT: &str = "file.import-midi";
const EXPORT: &str = "file.export-midi";

/// Opens the system's dialog of `file`, whose answer [`take_chosen_midi`] takes.
pub fn choose_midi_file(session: &Session, file: MidiFile) {
    let ask = |title| Ask::new(title).kind(t("MIDI files"), &EXTENSIONS);
    if file == MidiFile::Import {
        let ask = ask(t("Import MIDI")).several();
        files::ask(IMPORT, files::open(&ask));
        return;
    }
    let name = format!("{}.mid", session.project.title());
    files::ask(EXPORT, files::save(&ask(t("Export MIDI")).named(name)));
}

/// Imports the MIDI files chosen since the last frame, and saves the note tracks to the file
/// named. A problem shows as the project's alert.
pub fn take_chosen_midi(session: &mut Session) {
    if let Some(paths) = files::picked(IMPORT) {
        let _ = session.run("file.import-midi", &files_argument(&paths));
    }
    if let Some(path) = picked_file(EXPORT) {
        let options = Json::object([("format", "midi".into())]);
        let path = ("path", path.to_string_lossy().as_ref().into());
        let _ = session.run("save", &Json::object([path, ("options", options)]));
    }
}
