//! Decoding the compressed kinds of audio file: MP3, Ogg Vorbis and Opus, each trimmed to the
//! length the encoder was given, as a gapless decoder does.

use crate::shared::decode::{self, Audio};
use std::io::Cursor;

/// The samples an MP3 decoder puts out before the first one the encoder was given, besides the
/// encoder's own delay.
const MP3_DECODER_DELAY: usize = 529;

/// The rate every Opus stream decodes at.
const OPUS_RATE: u32 = 48_000;

/// The most samples per channel one Opus packet holds: 120 ms at 48 kHz.
const OPUS_PACKET_FRAMES: usize = 5760;

/// An MP3 file's audio. When its first frame is a Xing or Info frame with a LAME tag, that frame
/// is left out and the encoder's delay and padding are trimmed away.
pub fn mp3(bytes: &[u8]) -> Option<Audio> {
    let bytes = after_id3(bytes);
    let gapless = lame_tag(bytes);
    let frames = mp3_frames(bytes)?;
    let (rate, count) = frames
        .last()
        .map(|last| (last.sample_rate, last.channels))?;
    let heard = frames.iter().skip(usize::from(gapless.is_some()));
    let samples = heard.flat_map(|frame| &frame.data);
    let mut samples: Vec<f32> = samples.map(|&sample| f32::from(sample) / 32768.0).collect();
    if let Some((delay, padding)) = gapless {
        samples = trimmed(samples, count, delay, padding);
    }
    decode::interleaved_audio(u32::try_from(rate).ok()?, count, samples)
}

/// Every frame of an MP3 stream, decoded; None when the stream cannot be read.
fn mp3_frames(bytes: &[u8]) -> Option<Vec<minimp3::Frame>> {
    let mut decoder = minimp3::Decoder::new(bytes);
    let mut frames = Vec::new();
    loop {
        match decoder.next_frame() {
            Ok(frame) => frames.push(frame),
            Err(minimp3::Error::SkippedData) => {}
            Err(minimp3::Error::Eof | minimp3::Error::InsufficientData) => return Some(frames),
            Err(minimp3::Error::Io(_)) => return None,
        }
    }
}

/// The bytes after an ID3v2 tag at the start, whose size is written in 7-bit bytes.
fn after_id3(bytes: &[u8]) -> &[u8] {
    match bytes.get(..10) {
        Some(header) if header.starts_with(b"ID3") => {
            let size = header[6..]
                .iter()
                .fold(0, |size, &byte| size << 7 | usize::from(byte & 0x7f));
            bytes.get(10 + size..).unwrap_or_default()
        }
        _ => bytes,
    }
}

/// The encoder delay and padding that the LAME tag of a first Xing or Info frame gives, in
/// samples per channel.
fn lame_tag(bytes: &[u8]) -> Option<(usize, usize)> {
    let start = bytes.get(..200)?;
    let xing = start
        .windows(4)
        .position(|marker| marker == b"Xing" || marker == b"Info")?;
    let flags = start.get(xing + 7)?;
    let fields: usize = [4, 4, 100, 4]
        .iter()
        .enumerate()
        .filter(|(bit, _)| flags & (1 << bit) != 0)
        .map(|(_, size)| size)
        .sum();
    let lame = xing + 8 + fields;
    let delay_padding = start.get(lame + 21..lame + 24)?;
    let [high, middle, low] = [0, 1, 2].map(|index| usize::from(delay_padding[index]));
    Some((high << 4 | middle >> 4, (middle & 0x0f) << 8 | low))
}

/// The interleaved samples of `count` channels that the encoder was given: the decoder's output
/// without the encoder's `delay` and `padding`, in frames, which it added around them.
fn trimmed(samples: Vec<f32>, count: usize, delay: usize, padding: usize) -> Vec<f32> {
    let total = samples.len() / count.max(1);
    let kept = total.saturating_sub(delay + padding);
    let start = ((delay + MP3_DECODER_DELAY) * count).min(samples.len());
    let end = (start + kept * count).min(samples.len());
    samples[start..end].to_vec()
}

/// An Ogg Vorbis file's audio.
pub fn vorbis(bytes: &[u8]) -> Option<Audio> {
    let mut reader = lewton::inside_ogg::OggStreamReader::new(Cursor::new(bytes)).ok()?;
    let rate = reader.ident_hdr.audio_sample_rate;
    let mut channels = vec![Vec::new(); usize::from(reader.ident_hdr.audio_channels)];
    while let Some(packet) = reader.read_dec_packet_generic::<Vec<Vec<f32>>>().ok()? {
        for (channel, samples) in channels.iter_mut().zip(packet) {
            channel.extend(samples);
        }
    }
    let end = reader
        .get_last_absgp()
        .and_then(|end| usize::try_from(end).ok());
    for channel in &mut channels {
        channel.truncate(end.unwrap_or(channel.len()));
    }
    (!channels.is_empty()).then_some(Audio { rate, channels })
}

/// An Ogg Opus file of one or two channels: its audio at 48 kHz without the pre-skip, ending
/// where the last page's granule position says, with the output gain of its header applied.
pub fn opus(bytes: &[u8]) -> Option<Audio> {
    let mut reader = ogg::PacketReader::new(Cursor::new(bytes));
    let head = reader.read_packet().ok()??.data;
    let count = usize::from(*head.get(9)?);
    let layout = match count {
        1 => opus::Channels::Mono,
        2 => opus::Channels::Stereo,
        _ => return None,
    };
    let pre_skip = usize::from(u16::from_le_bytes([*head.get(10)?, *head.get(11)?]));
    let gain = f32::from(i16::from_le_bytes([*head.get(16)?, *head.get(17)?])) / 256.0;
    let mut decoder = opus::Decoder::new(OPUS_RATE, layout).ok()?;
    reader.read_packet().ok()??;
    let (mut samples, mut end) = (Vec::new(), 0);
    let mut decoded = vec![0.0; OPUS_PACKET_FRAMES * count];
    while let Some(packet) = reader.read_packet().ok()? {
        let frames = decoder
            .decode_float(&packet.data, &mut decoded, false)
            .ok()?;
        samples.extend_from_slice(&decoded[..frames * count]);
        end = usize::try_from(packet.absgp_page()).ok()?;
    }
    let scale = 10f32.powf(gain / 20.0);
    let kept = samples
        .iter()
        .skip(pre_skip * count)
        .take(end.saturating_sub(pre_skip) * count);
    decode::interleaved_audio(
        OPUS_RATE,
        count,
        kept.map(|sample| sample * scale).collect(),
    )
}
