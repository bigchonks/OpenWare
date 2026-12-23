//! Decoding the compressed kinds of audio file: MP3, Ogg Vorbis and Opus, each trimmed to the
//! length the encoder was given, as a gapless decoder does.

use crate::shared::decode::{self, Audio};
use std::io::Cursor;
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{Decoder, DecoderOptions};
use symphonia::core::formats::{FormatOptions, FormatReader};
use symphonia::core::io::MediaSourceStream;
use symphonia::default::codecs::MpaDecoder;
use symphonia::default::formats::MpaReader;

/// The samples an MP3 decoder puts out before the first one the encoder was given, besides the
/// encoder's own delay.
const MP3_DECODER_DELAY: usize = 529;

/// The rate every Opus stream decodes at.
const OPUS_RATE: u32 = 48_000;

/// The most samples per channel one Opus packet holds: 120 ms at 48 kHz.
const OPUS_PACKET_FRAMES: usize = 5760;

/// An MP3 file's audio. When its first frame is a Xing or Info frame with a LAME tag, that frame,
/// which the reader leaves out, says the encoder's delay and padding, which are trimmed away.
pub fn mp3(bytes: &[u8]) -> Option<Audio> {
    let bytes = after_id3(bytes);
    let (rate, count, mut samples) = mp3_samples(bytes)?;
    if let Some((delay, padding)) = lame_tag(bytes) {
        samples = trimmed(samples, count, delay, padding);
    }
    decode::interleaved_audio(rate, count, samples)
}

/// Every frame of an MP3 stream decoded, its samples interleaved, none trimmed away: symphonia
/// trims only where it is asked to. With its rate and channels; None when it holds no frame. A
/// frame that is damaged is left out.
fn mp3_samples(bytes: &[u8]) -> Option<(u32, usize, Vec<f32>)> {
    let source = MediaSourceStream::new(Box::new(Cursor::new(bytes.to_vec())), Default::default());
    let mut reader = MpaReader::try_new(source, &FormatOptions::default()).ok()?;
    let parameters = &reader.default_track()?.codec_params;
    let mut decoder = MpaDecoder::try_new(parameters, &DecoderOptions::default()).ok()?;
    let mut samples = Vec::new();
    let mut heard = None;
    // The end of the file is an error too: the only one of a file that is all in memory.
    while let Ok(packet) = reader.next_packet() {
        let Ok(decoded) = decoder.decode(&packet) else {
            continue;
        };
        let spec = *decoded.spec();
        let mut frame = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
        frame.copy_interleaved_ref(decoded);
        samples.extend_from_slice(frame.samples());
        heard = Some((spec.rate, spec.channels.count()));
    }
    let (rate, count) = heard?;
    Some((rate, count, samples))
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
