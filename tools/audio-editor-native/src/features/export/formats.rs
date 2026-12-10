//! The formats save exports in besides WAV, each with its options (audio.export-formats): AIFF,
//! FLAC, MP3, Ogg Vorbis and Opus.

use super::aiff::{AIFF_ENCODINGS, aiff};
use super::lossy::{Mp3, mp3, opus, vorbis};
use super::wav::{ENCODINGS, Encoding, wav};
use super::{flac::flac, whole};
use crate::shared::{dither::dithered, json::Json};

/// The file of `audio`, one list of samples per channel at `rate` Hz, in `format` with the
/// options it takes: encoding for wav and aiff, level and bitDepth for flac, bitrateMode with
/// bitrate or quality for mp3, quality for ogg and bitrate for opus. Samples stored as whole
/// numbers are rounded with `dither`. An option it cannot export rejects.
pub fn encode(
    format: &str,
    audio: &[Vec<f32>],
    (rate, dither): (u32, &str),
    options: &Json,
) -> Result<Vec<u8>, String> {
    let option = |name, default, range: std::ops::RangeInclusive<usize>| {
        whole(options, name, default, |value| range.contains(&value))
    };
    let audio = &dithered(audio, integer_bits(format, options)?, dither);
    match format {
        "wav" => Ok(wav(audio, rate, encoding(options, &ENCODINGS, "WAV")?)),
        "aiff" => Ok(aiff(
            audio,
            rate,
            encoding(options, &AIFF_ENCODINGS, "AIFF")?,
        )),
        "flac" => {
            let bits = option("bitDepth", 16, 16..=24).and_then(bit_depth)?;
            flac(audio, rate, option("level", 5, 0..=8)?, bits)
        }
        "mp3" => mp3(audio, rate, mp3_bits(options)?),
        "ogg" => vorbis(audio, rate, option("quality", 5, 0..=10)?),
        "opus" => opus(audio, option("bitrate", 128, 6..=256)?),
        _ => Err(format!("{format} is not a format this build exports.")),
    }
}

/// The bits of each sample a file of `format` with `options` stores as a whole number, or None
/// when it stores floats or codes the audio with loss.
fn integer_bits(format: &str, options: &Json) -> Result<Option<u16>, String> {
    let pcm = |encoding: &Encoding| (encoding.tag == 1).then_some(encoding.bits);
    match format {
        "wav" => Ok(pcm(encoding(options, &ENCODINGS, "WAV")?)),
        "aiff" => Ok(pcm(encoding(options, &AIFF_ENCODINGS, "AIFF")?)),
        "flac" => {
            let bits = whole(options, "bitDepth", 16, |bits| (16..=24).contains(&bits));
            bits.and_then(bit_depth).map(Some)
        }
        _ => Ok(None),
    }
}

/// The encoding of `encodings` the encoding option names, the first by default.
fn encoding<'a>(
    options: &Json,
    encodings: &'a [Encoding],
    kind: &str,
) -> Result<&'a Encoding, String> {
    let Some(id) = options.get("encoding").and_then(Json::as_str) else {
        return Ok(&encodings[0]);
    };
    let known = encodings.iter().find(|known| known.id == id);
    known.ok_or(format!("{id} is not an encoding of {kind} files."))
}

/// A FLAC bit depth, which is 16 or 24.
fn bit_depth(bits: usize) -> Result<u16, String> {
    match bits {
        16 | 24 => Ok(bits as u16),
        _ => Err(format!("FLAC files cannot hold {bits}-bit samples.")),
    }
}

/// How an MP3 spends its bits, as its options say: bitrateMode preset, the default, with quality
/// 0 to 3 for Insane, Extreme, Standard (the default) and Medium; variable with quality 0 to 9; or
/// average and constant with bitrate, 128 kbps by default.
pub fn mp3_bits(options: &Json) -> Result<Mp3, String> {
    let quality = |levels| whole(options, "quality", 2, |level| level < levels);
    let bitrate = || whole(options, "bitrate", 128, |rate| (8..=320).contains(&rate));
    match options.get("bitrateMode").and_then(Json::as_str) {
        None | Some("preset") => Ok(PRESETS[quality(PRESETS.len())?]),
        Some("variable") => Ok(Mp3::Variable(quality(10)?)),
        Some("average") => Ok(Mp3::average(bitrate()?)),
        Some("constant") => Ok(Mp3::Constant(bitrate()? as u16)),
        Some(mode) => Err(format!("{mode} is not a bit rate mode of MP3 files.")),
    }
}

/// The presets: Insane, Extreme, Standard and Medium.
const PRESETS: [Mp3; 4] = [
    Mp3::Constant(320),
    Mp3::Variable(0),
    Mp3::Variable(2),
    Mp3::Variable(4),
];
