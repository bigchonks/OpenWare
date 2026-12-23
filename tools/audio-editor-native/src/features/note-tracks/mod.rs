//! Note tracks (audio.note-tracks): File > Import > MIDI makes a note track of each MIDI file,
//! which draws its notes against a piano keyboard and lists them; Up Octave and Down Octave in its
//! Track menu move every note, and File > Export Other > Export MIDI saves the note tracks.

mod lane;
mod midi_file;
#[cfg(test)]
mod tests;

use crate::model::note::read_midi;
use crate::model::project::{Project, Track};
use crate::model::session::{Command, Request};
use crate::shared::chosen_files::{files, name_and_path, track_name};
use crate::shared::json::Json::{self, Number};
use crate::shared::text::translate;
use eframe::egui::Ui;
use openware_native::ui;

pub use lane::note_lane;
pub use midi_file::{MidiFile, choose_midi_file, take_chosen_midi};

pub const COMMANDS: [Command; 3] = [
    Command::new("file.import-midi", import_midi),
    Command::new("track.up-octave", up_octave),
    Command::new("track.down-octave", down_octave),
];

/// The Track menu's items of a note track, with the command each runs.
const OCTAVE_ITEMS: [(&str, &str); 2] = [
    ("Up Octave", "track.up-octave"),
    ("Down Octave", "track.down-octave"),
];

/// The semitones of an octave.
const OCTAVE: i16 = 12;

/// Imports each MIDI file as a note track below the others, named after the file, each a step of
/// the history. A file that cannot be read is a problem naming it, and then nothing is imported.
fn import_midi(project: &mut Project, args: &Json) -> Result<Json, String> {
    let tracks = files(args)
        .iter()
        .map(|file| note_track(file, project.rate))
        .collect::<Result<Vec<_>, String>>()?;
    for (file, track) in tracks {
        project.add_track(track);
        project.push_step("Import", format!("Imported MIDI from {file}"));
    }
    Ok(Json::Null)
}

/// The name of a MIDI file and the note track it makes at `rate`.
fn note_track(file: &Json, rate: u32) -> Result<(&str, Track), String> {
    let (name, path) = name_and_path(file);
    let bytes =
        openware_native::files::read(path).map_err(|_| format!("{name} cannot be read."))?;
    let notes = read_midi(&bytes).map_err(|reason| format!("{name} cannot be read: {reason}."))?;
    Ok((name, Track::note_track(&track_name(name), rate, notes)))
}

fn up_octave(project: &mut Project, args: &Json) -> Result<Json, String> {
    transpose(project, args, ("Up Octave", OCTAVE))
}

fn down_octave(project: &mut Project, args: &Json) -> Result<Json, String> {
    transpose(project, args, ("Down Octave", -OCTAVE))
}

/// Moves every note of the note track `args` names by `semitones`, as the step `name`.
fn transpose(
    project: &mut Project,
    args: &Json,
    (name, semitones): (&str, i16),
) -> Result<Json, String> {
    let index = args.get("track").and_then(Json::as_index);
    let track = index.and_then(|index| project.tracks.get_mut(index));
    let track = track.ok_or("Choose a note track by its index among the tracks.")?;
    track.transpose(semitones)?;
    let message = format!("Moved the notes of {} by an octave", track.name);
    project.push_step(name, message);
    Ok(Json::Null)
}

/// The Track menu's items of a note track, the track at `index`: Up Octave and Down Octave; the
/// command of the item chosen.
pub fn octave_items(ui: &mut Ui, index: usize) -> Option<Request> {
    let mut chosen = None;
    for (name, command) in OCTAVE_ITEMS {
        if ui::menu_item(ui, &translate(name), None).clicked() {
            chosen = Some(command);
        }
    }
    let args = Json::object([("track", Number(index as f64))]);
    chosen.map(|command| (command, args))
}
