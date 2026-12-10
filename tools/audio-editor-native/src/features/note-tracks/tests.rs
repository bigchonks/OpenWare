use super::COMMANDS;
use crate::model::note::{Note, read_midi};
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;
use std::path::PathBuf;

/// A Standard MIDI File of one track at `per_quarter` ticks per quarter note that sets the tempo
/// to `tempo` microseconds per quarter note, then strikes middle C for a quarter note.
fn middle_c(per_quarter: u16, tempo: u32) -> Vec<u8> {
    let mut track = vec![0x00, 0xFF, 0x51, 0x03];
    track.extend(&tempo.to_be_bytes()[1..]);
    track.extend([0x00, 0x90, 60, 100]);
    track.extend(variable_length(u32::from(per_quarter)));
    track.extend([0x80, 60, 0, 0x00, 0xFF, 0x2F, 0x00]);
    let mut file = b"MThd".to_vec();
    file.extend([0, 0, 0, 6, 0, 0, 0, 1]);
    file.extend(per_quarter.to_be_bytes());
    file.extend(b"MTrk");
    file.extend((track.len() as u32).to_be_bytes());
    file.extend(track);
    file
}

/// `value` as a MIDI variable-length number.
fn variable_length(value: u32) -> Vec<u8> {
    let mut bytes = vec![(value & 0x7F) as u8];
    let mut rest = value >> 7;
    while rest > 0 {
        bytes.insert(0, (rest & 0x7F) as u8 | 0x80);
        rest >>= 7;
    }
    bytes
}

/// Writes `bytes` to a file named `name` of its own, and gives the files argument choosing it.
fn chosen(name: &str, bytes: &[u8]) -> Json {
    let folder = std::env::temp_dir().join(format!("note-tracks-{}-{name}", std::process::id()));
    std::fs::create_dir_all(&folder).unwrap();
    let path: PathBuf = folder.join(name);
    std::fs::write(&path, bytes).unwrap();
    let file = Json::object([
        ("name", name.into()),
        ("path", path.to_string_lossy().as_ref().into()),
    ]);
    Json::object([("files", Json::Array(vec![file]))])
}

#[test]
fn a_file_reads_as_its_notes_in_seconds_through_its_tempo() {
    let notes = read_midi(&middle_c(480, 500_000)).unwrap();
    let note = Note {
        pitch: 60,
        start: 0.0,
        end: 0.5,
        velocity: 100,
    };
    assert_eq!(notes, [note]);
    let slower = read_midi(&middle_c(96, 1_000_000)).unwrap();
    assert!((slower[0].end - 1.0).abs() < 1e-9);
    assert_eq!(note.name(), "C4");
}

#[test]
fn importing_makes_a_note_track_and_octaves_move_its_notes_within_midi() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let files = chosen("melody.mid", &middle_c(480, 500_000));
    session.run("file.import-midi", &files).unwrap();
    let track = &session.project.tracks[0];
    assert_eq!(
        (track.name.as_str(), track.holds_audio()),
        ("melody", false)
    );
    let up = Json::parse(r#"{"track":0}"#).unwrap();
    session.run("track.up-octave", &up).unwrap();
    let pitch = |session: &Session| session.project.tracks[0].notes.as_ref().unwrap()[0].pitch;
    assert_eq!(pitch(&session), 72);
    for _ in 0..4 {
        session.run("track.up-octave", &up).unwrap();
    }
    assert!(session.run("track.up-octave", &up).is_err());
    assert_eq!(pitch(&session), 120);
    session
        .project
        .add_track(Track::new("tone", 10, vec![vec![0.0; 10]]));
    let audio = Json::parse(r#"{"track":1}"#).unwrap();
    assert!(session.run("track.down-octave", &audio).is_err());
}

#[test]
fn the_note_tracks_save_as_a_midi_file_that_reads_back() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    assert!(session.project.midi_file().is_err());
    session
        .run(
            "file.import-midi",
            &chosen("a.mid", &middle_c(96, 1_000_000)),
        )
        .unwrap();
    let saved = read_midi(&session.project.midi_file().unwrap()).unwrap();
    assert_eq!(saved.len(), 1);
    assert!((saved[0].end - 1.0).abs() < 1e-3, "{saved:?}");
}

#[test]
fn a_file_that_is_not_midi_is_a_problem_and_imports_nothing() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let files = chosen("noise.mid", b"not a MIDI file");
    let problem = session.run("file.import-midi", &files).unwrap_err();
    assert!(problem.starts_with("noise.mid cannot be read"), "{problem}");
    assert!(session.project.tracks.is_empty());
}
