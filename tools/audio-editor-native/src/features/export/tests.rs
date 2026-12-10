use super::wav::{alaw, ulaw};
use super::{COMMANDS, ExportDialog};
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::mix::resample;
use hound::WavReader;
use std::path::PathBuf;

/// A session of tracks named a, b and so on, each at 10 Hz with these channels.
pub(super) fn session(tracks: Vec<Vec<Vec<f32>>>) -> Session {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    for (index, channels) in tracks.into_iter().enumerate() {
        let name = char::from(b'a' + index as u8).to_string();
        session.project.add_track(Track::new(&name, 10, channels));
    }
    session
}

/// Saves with `options` to a file of its own named `file`, and resolves with its name and path.
pub(super) fn save(
    session: &mut Session,
    file: &str,
    options: &str,
) -> Result<(Json, PathBuf), String> {
    let path = std::env::temp_dir().join(format!("audio-editor-export-{file}"));
    let path_text = Json::from(path.to_string_lossy().as_ref());
    let options = Json::parse(options).unwrap();
    let args = Json::object([("path", path_text), ("options", options)]);
    Ok((session.run("save", &args)?, path))
}

/// The saved file's channel count, rate and bits per sample, and its samples by channel.
fn read(path: &PathBuf) -> ((u16, u32, u16), Vec<Vec<f32>>) {
    let mut reader = WavReader::open(path).unwrap();
    let spec = reader.spec();
    let full = 2f32.powi(i32::from(spec.bits_per_sample) - 1);
    let samples = reader.samples::<i32>().map(Result::unwrap);
    let samples: Vec<f32> = samples.map(|sample| sample as f32 / full).collect();
    let count = usize::from(spec.channels);
    let channel = |at: usize| samples.iter().skip(at).step_by(count).copied().collect();
    let format = (spec.channels, spec.sample_rate, spec.bits_per_sample);
    (format, (0..count).map(channel).collect())
}

#[test]
fn a_default_export_is_the_whole_mix_as_mono_16_bit_named_after_the_first_track() {
    let mut session = session(vec![vec![vec![0.5, -0.25, 0.0, 0.125]]]);
    let (name, path) = save(&mut session, "default.wav", "{}").unwrap();
    assert_eq!(name, Json::from("a.wav"));
    let expected = vec![vec![0.5, -0.25, 0.0, 0.125]];
    assert_eq!(read(&path), ((1, 10, 16), expected));
}

#[test]
fn tracks_are_summed_without_limiting_and_clipped_at_full_scale() {
    let mut session = session(vec![vec![vec![0.75, -0.75]], vec![vec![0.5, -0.5]]]);
    let (_, path) = save(&mut session, "mix.wav", "{}").unwrap();
    assert_eq!(read(&path).1, vec![vec![32767.0 / 32768.0, -1.0]]);
}

#[test]
fn stereo_needs_two_channels_and_a_mono_mix_averages_them() {
    let stereo = vec![vec![0.5, 0.5], vec![0.0, 0.25]];
    let mut session = session(vec![stereo, vec![vec![0.25, 0.0]]]);
    let (_, path) = save(&mut session, "stereo.wav", "{}").unwrap();
    assert_eq!(read(&path).1, vec![vec![0.75, 0.5], vec![0.25, 0.25]]);
    let (_, path) = save(&mut session, "mono.wav", r#"{"channels": 1}"#).unwrap();
    assert_eq!(read(&path).1, vec![vec![0.5, 0.375]]);
}

#[test]
fn the_selection_range_holds_the_selected_time_of_the_selected_tracks() {
    let mut session = session(vec![vec![vec![0.5; 10]], vec![vec![0.25; 10]]]);
    session.project.tracks[1].selected = true;
    let selection = &mut session.project.selection;
    (selection.start, selection.end) = (0.2, 0.5);
    let options = r#"{"range": "selection", "name": "part.wav"}"#;
    let (name, path) = save(&mut session, "part.wav", options).unwrap();
    assert_eq!(name, Json::from("part.wav"));
    assert_eq!(read(&path).1, vec![vec![0.25; 3]]);
}

#[test]
fn trimming_blank_space_starts_the_file_at_the_first_clip() {
    let mut session = session(vec![vec![vec![0.5, 0.25]]]);
    session.project.tracks[0].clips[0].start = 0.3;
    let (_, path) = save(&mut session, "late.wav", "{}").unwrap();
    assert_eq!(read(&path).1, vec![vec![0.0, 0.0, 0.0, 0.5, 0.25]]);
    let (_, path) = save(&mut session, "trimmed.wav", r#"{"trimBlank": true}"#).unwrap();
    assert_eq!(read(&path).1, vec![vec![0.5, 0.25]]);
}

#[test]
fn each_encoding_is_written_with_its_format_tag_and_sample_size() {
    let mut session = session(vec![vec![vec![0.5, -0.5]]]);
    let encodings = [("pcm24", 1, 24), ("pcm8u", 1, 8), ("float64", 3, 64)];
    for (encoding, tag, bits) in encodings.into_iter().chain([("alaw", 6, 8)]) {
        let options = format!(r#"{{"encoding": "{encoding}", "rate": 20}}"#);
        let (_, path) = save(&mut session, encoding, &options).unwrap();
        let bytes = std::fs::read(path).unwrap();
        let read = |at: usize| u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap());
        // The format tag and channel count, the rate, and the bits per sample and data's size.
        let header = [read(20) & 0xFFFF, read(24), read(34) & 0xFFFF, read(40)];
        assert_eq!(header, [tag, 20, bits, 4 * bits / 8], "{encoding}");
    }
}

#[test]
fn g711_keeps_the_sign_and_the_size_of_samples() {
    let ulaw = [0, -1, 32767, -32768].map(ulaw);
    assert_eq!(ulaw, [0xFF, 0x7F, 0x80, 0x00]);
    let alaw = [0, -1, 32767, -32768].map(alaw);
    assert_eq!(alaw, [0xD5, 0x55, 0xAA, 0x2A]);
}

#[test]
fn resampling_keeps_the_length_and_level_of_a_tone() {
    let tone: Vec<f32> = (0..4410).map(|n| (n as f32 * 0.0627).sin() * 0.5).collect();
    let half = resample(&tone, (44100, 22050), 16.0);
    assert_eq!(half.len(), 2205);
    let peak = half[100..2100].iter().map(|sample| sample.abs());
    let peak = peak.fold(0f32, f32::max);
    assert!((peak - 0.5).abs() < 0.005, "peak {peak}");
}

#[test]
fn what_cannot_be_exported_rejects_saying_why() {
    let mut session = session(vec![vec![vec![0.5, 0.5]]]);
    let none = save(&mut session, "none.wav", r#"{"range": "selection"}"#);
    assert_eq!(none.unwrap_err(), "There is no audio to export.");
    let encoding = save(&mut session, "bad.wav", r#"{"encoding": "pcm12"}"#);
    let unknown = "pcm12 is not an encoding of WAV files.";
    assert_eq!(encoding.unwrap_err(), unknown);
    let channels = save(&mut session, "bad.wav", r#"{"channels": 3}"#);
    assert_eq!(channels.unwrap_err(), "The channels cannot be 3.");
}

#[test]
fn the_dialog_exports_the_project_as_save_does_by_default() {
    let session = session(vec![vec![vec![0.5], vec![0.5]]]);
    let (command, args) = ExportDialog::new(&session.project, Some("/tmp")).request();
    assert_eq!(command, "save");
    assert_eq!(args.get("path"), Some(&Json::from("/tmp/a.wav")));
    let options = r#"{"name":"a.wav","range":"project","rate":10,"channels":2,"trimBlank":false,"format":"wav","encoding":"pcm16"}"#;
    assert_eq!(args.get("options"), Some(&Json::parse(options).unwrap()));
}

#[test]
fn only_the_tracks_heard_are_mixed_at_their_gain_and_pan() {
    let mut session = session(vec![vec![vec![0.5, 0.5]], vec![vec![0.25; 4]]]);
    let tracks = &mut session.project.tracks;
    (tracks[0].mix.pan, tracks[1].mix.mute) = (-100.0, true);
    let (_, path) = save(&mut session, "panned.wav", "{}").unwrap();
    assert_eq!(read(&path).1, vec![vec![0.5, 0.5], vec![0.0, 0.0]]);
    let tracks = &mut session.project.tracks;
    (tracks[1].mix.solo, tracks[1].mix.gain) = (true, 20.0 * 2f64.log10());
    let (_, path) = save(&mut session, "soloed.wav", "{}").unwrap();
    let (format, channels) = read(&path);
    assert_eq!((format.0, channels[0].len()), (1, 4));
    assert!(channels[0].iter().all(|sample| (sample - 0.5).abs() < 1e-4));
    let tracks = &mut session.project.tracks;
    (tracks[0].mix.mute, tracks[1].mix.solo) = (true, false);
    let muted = save(&mut session, "muted.wav", "{}");
    assert_eq!(muted.unwrap_err(), "All audio is muted.");
}
