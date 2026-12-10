//! The system's file dialogs of MIDI files: File > Import > MIDI and File > Export Other > Export
//! MIDI.

use crate::model::session::Session;
use crate::shared::chosen_files::files_argument;
use crate::shared::json::Json;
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

/// The system's dialog of `file`, then the import of the files chosen, or the save of the note
/// tracks to the file named. A problem shows as the project's alert.
pub fn choose_midi_file(session: &mut Session, file: MidiFile) {
    let dialog = rfd::FileDialog::new().add_filter(t("MIDI files"), &EXTENSIONS);
    if file == MidiFile::Import {
        if let Some(paths) = dialog.set_title(t("Import MIDI")).pick_files() {
            let _ = session.run("file.import-midi", &files_argument(&paths));
        }
        return;
    }
    let name = format!("{}.mid", session.project.title());
    let dialog = dialog.set_title(t("Export MIDI")).set_file_name(name);
    if let Some(path) = dialog.save_file() {
        let options = Json::object([("format", "midi".into())]);
        let path = ("path", path.to_string_lossy().as_ref().into());
        let _ = session.run("save", &Json::object([path, ("options", options)]));
    }
}
