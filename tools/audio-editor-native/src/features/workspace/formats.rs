//! The kinds of audio file the editor imports (audio.import-formats): WAV, AIFF, FLAC, MP3, Ogg
//! Vorbis and Opus, each told by its first bytes rather than its name.

use super::{aiff, compressed};
use crate::shared::decode::{self, Audio};

/// The file dialog's filters for audio after All supported files: each a name and the extensions
/// it offers.
pub const FILTERS: [(&str, &[&str]); 5] = [
    (
        "WAV, AIFF and other uncompressed types",
        &["wav", "aif", "aiff", "aifc"],
    ),
    ("MP3 files", &["mp3"]),
    ("Ogg Vorbis files", &["ogg", "oga"]),
    ("Opus files", &["opus"]),
    ("FLAC files", &["flac"]),
];

/// The audio a file holds, read as the kind its first bytes show; None for a file that holds no
/// audio the editor reads.
pub fn read(bytes: &[u8]) -> Option<Audio> {
    match bytes.get(..4)? {
        b"RIFF" => decode::wav(bytes),
        b"FORM" => aiff::read(bytes),
        b"fLaC" => flac(bytes),
        b"OggS" if holds(bytes, b"OpusHead") => compressed::opus(bytes),
        b"OggS" => compressed::vorbis(bytes),
        _ => compressed::mp3(bytes),
    }
}

/// Whether the first page of an Ogg file holds `marker`, which names the codec of its stream.
fn holds(bytes: &[u8], marker: &[u8]) -> bool {
    let first_page = &bytes[..bytes.len().min(80)];
    first_page.windows(marker.len()).any(|part| part == marker)
}

/// A FLAC file's audio, scaled so that full scale is 1.
fn flac(bytes: &[u8]) -> Option<Audio> {
    let mut reader = claxon::FlacReader::new(bytes).ok()?;
    let info = reader.streaminfo();
    let full_scale = 2f32.powi(i32::try_from(info.bits_per_sample).ok()? - 1);
    let samples = reader
        .samples()
        .map(|sample| sample.map(|value| value as f32 / full_scale));
    let samples = samples.collect::<Result<_, _>>().ok()?;
    let count = usize::try_from(info.channels).ok()?;
    decode::interleaved_audio(info.sample_rate, count, samples)
}

/// `extensions` in lower and upper case, as the system's file dialogs match them.
pub fn cased(extensions: &[&str]) -> Vec<String> {
    let cases = |extension: &&str| [extension.to_string(), extension.to_uppercase()];
    extensions.iter().flat_map(cases).collect()
}
