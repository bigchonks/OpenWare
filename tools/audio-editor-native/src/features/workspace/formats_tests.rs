use super::formats::{FILTERS, cased, read};
use super::{COMMANDS, files_argument};
use crate::model::session::Session;
use crate::shared::decode::Audio;
use crate::shared::signal::{frequency, rms};
use std::path::PathBuf;

/// A fixture the validation tests import: the same one-second 440 Hz tone at half scale in each
/// kind of file.
fn fixture(name: &str) -> PathBuf {
    let folder = env!("CARGO_MANIFEST_DIR");
    PathBuf::from(format!(
        "{folder}/../../product/fixtures/audio-editor-native/{name}"
    ))
}

fn decoded(name: &str) -> Audio {
    read(&std::fs::read(fixture(name)).unwrap()).unwrap()
}

/// How closely `samples` follow tone.wav, 1 when they line up with it exactly.
fn likeness(samples: &[f32]) -> f32 {
    let tone = decoded("tone.wav").channels.remove(0);
    let shared: f32 = samples.iter().zip(&tone).map(|(a, b)| a * b).sum();
    shared / tone.iter().map(|sample| sample * sample).sum::<f32>()
}

#[test]
fn lossless_files_hold_the_same_samples_as_the_wav() {
    let tone = decoded("tone.wav");
    for name in ["tone.flac", "tone.aiff"] {
        let audio = decoded(name);
        assert_eq!(audio.rate, 44_100, "{name}");
        assert_eq!(audio.channels, tone.channels, "{name}");
    }
}

#[test]
fn mp3_and_vorbis_are_trimmed_to_the_encoded_length() {
    for name in ["tone.mp3", "tone.ogg"] {
        let audio = decoded(name);
        assert_eq!(audio.rate, 44_100, "{name}");
        assert_eq!(audio.channels.len(), 1, "{name}");
        assert_eq!(audio.channels[0].len(), 44_100, "{name}");
        let likeness = likeness(&audio.channels[0]);
        assert!((likeness - 1.0).abs() < 0.02, "{name} lines up: {likeness}");
    }
}

#[test]
fn opus_decodes_at_48_khz_without_the_pre_skip() {
    let audio = decoded("tone.opus");
    assert_eq!(audio.rate, 48_000);
    assert_eq!(audio.channels[0].len(), 48_000);
    let level = rms(&audio.channels[0]);
    assert!((level + 9.03).abs() < 0.5, "RMS {level} dB");
    let hertz = frequency(&audio.channels[0]) * 48_000.0 / 44_100.0;
    assert!((hertz - 440.0).abs() < 5.0, "{hertz} Hz");
}

#[test]
fn little_endian_aiff_c_reads_its_samples() {
    let common = [
        &[0, 1, 0, 0, 0, 2, 0, 16, 0x40, 0x0e, 0xac, 0x44][..],
        &[0; 6],
        b"sowt",
    ]
    .concat();
    let sound = [&[0; 8][..], &[0x00, 0x40, 0x00, 0xc0]].concat();
    let mut bytes = b"FORM\0\0\0\0AIFC".to_vec();
    for (id, body) in [(b"COMM", common), (b"SSND", sound)] {
        bytes.extend([&id[..], &(body.len() as u32).to_be_bytes(), &body].concat());
    }
    let audio = read(&bytes).unwrap();
    assert_eq!(audio.rate, 44_100);
    assert_eq!(audio.channels, [vec![0.5, -0.5]]);
}

#[test]
fn bytes_of_no_audio_file_are_not_read() {
    assert!(read(b"plain text, not audio").is_none());
    assert!(read(b"FORM\0\0\0\x04TEXT").is_none());
}

#[test]
fn every_kind_imports_as_a_track_named_after_its_file() {
    let names = [
        "tone.flac",
        "tone.aiff",
        "tone.mp3",
        "tone.ogg",
        "tone.opus",
    ];
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let paths: Vec<PathBuf> = names.iter().map(|name| fixture(name)).collect();
    session
        .run("file.import-audio", &files_argument(&paths))
        .unwrap();
    let tracks = &session.project.tracks;
    assert_eq!(tracks.len(), 5);
    for track in tracks {
        assert_eq!((track.name.as_str(), track.clips.len()), ("tone", 1));
    }
}

#[test]
fn the_file_dialog_offers_each_kind_in_both_cases() {
    let offered: Vec<&str> = FILTERS.iter().map(|(name, _)| *name).collect();
    assert_eq!(offered[0], "WAV, AIFF and other uncompressed types");
    assert_eq!(cased(&["mp3", "opus"]), ["mp3", "MP3", "opus", "OPUS"]);
}
