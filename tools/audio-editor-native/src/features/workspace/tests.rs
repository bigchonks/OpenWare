use super::{COMMANDS, files_argument, track_name};
use crate::model::project::{Clip, Track};
use crate::model::session::Session;
use hound::{SampleFormat, WavSpec, WavWriter};
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};

static FOLDERS: AtomicUsize = AtomicUsize::new(0);

/// A file of this name in a new temporary folder.
fn file(name: &str) -> PathBuf {
    let folder = FOLDERS.fetch_add(1, Ordering::Relaxed);
    let folder = format!("audio-editor-{}-{folder}", std::process::id());
    let folder = std::env::temp_dir().join(folder);
    std::fs::create_dir_all(&folder).unwrap();
    folder.join(name)
}

/// A 16-bit WAV file at 100 Hz, `frames` long, with each channel at its level.
fn wav(name: &str, levels: &[f32], frames: usize) -> PathBuf {
    let (path, channels) = (file(name), levels.len() as u16);
    let spec = WavSpec {
        channels,
        sample_rate: 100,
        bits_per_sample: 16,
        sample_format: SampleFormat::Int,
    };
    let mut writer = WavWriter::create(&path, spec).unwrap();
    for level in levels.iter().cycle().take(frames * levels.len()) {
        writer.write_sample((level * 32768.0) as i16).unwrap();
    }
    writer.finalize().unwrap();
    path
}

/// Each track after importing `paths`, as its name, channels and rate, and its clips' spans.
fn import(session: &mut Session, paths: &[PathBuf]) -> Vec<String> {
    let files = files_argument(paths);
    session.run("file.import-audio", &files).unwrap();
    session.project.tracks.iter().map(describe).collect()
}

fn describe(track: &Track) -> String {
    let (name, count, rate) = (&track.name, track.channels, track.rate);
    let span = |clip: &Clip| format!("{} {}-{}", clip.name, clip.start, clip.end(track.rate()));
    let spans: Vec<String> = track.clips.iter().map(span).collect();
    format!("{name}/{count}/{rate}: {}", spans.join(", "))
}

#[test]
fn a_track_is_named_after_its_file_without_the_extension() {
    assert_eq!(track_name("tone.wav"), "tone");
    assert_eq!(track_name("take.2.wav"), "take.2");
    assert_eq!(track_name(".hidden"), ".hidden");
}

#[test]
fn importing_into_an_empty_project_adds_a_track_with_one_clip_and_fits_the_view() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let tracks = import(&mut session, &[wav("tone.wav", &[0.5], 200)]);
    assert_eq!(tracks, ["tone/1/100: tone 0-2"]);
    let view = session.project.view;
    assert_eq!([view.start, view.end], [0.0, 2.0]);
    assert!(!session.project.tracks[0].selected);
    assert_eq!(session.project.tracks[0].clips[0].channels[0][0], 0.5);
}

#[test]
fn files_imported_together_go_below_the_others_in_the_order_given() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    import(&mut session, &[wav("tone.wav", &[0.5], 100)]);
    let stereo = wav("stereo.wav", &[0.5, 0.0], 100);
    let tracks = import(&mut session, &[stereo, wav("gap.wav", &[0.0], 300)]);
    assert_eq!(
        tracks[1..],
        ["stereo/2/100: stereo 0-1", "gap/1/100: gap 0-3"]
    );
    let end = session.project.view.end;
    assert_eq!(end, 1.0, "a project with audio keeps its view");
}

#[test]
fn a_file_that_cannot_be_read_is_a_problem_naming_it_and_nothing_is_imported() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    import(&mut session, &[wav("tone.wav", &[0.5], 100)]);
    let notes = file("notes.txt");
    std::fs::write(&notes, "Plain text, not audio.").unwrap();
    let files = files_argument(&[wav("gap.wav", &[0.0], 300), notes]);
    let problem = Err("notes.txt is not a readable audio file.".to_string());
    assert_eq!(session.run("file.import-audio", &files), problem);
    assert_eq!(session.project.tracks.len(), 1);
    assert_eq!(session.project.problem, problem.err());
}

#[test]
fn opening_audio_files_replaces_the_project() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    import(&mut session, &[wav("tone.wav", &[0.5], 100)]);
    let files = files_argument(&[wav("gap.wav", &[0.0], 300)]);
    session.run("open", &files).unwrap();
    let tracks: Vec<String> = session.project.tracks.iter().map(describe).collect();
    assert_eq!(tracks, ["gap/1/100: gap 0-3"]);
}
