//! Writing audio in the lossy formats: MP3, Ogg Vorbis and Opus.

use super::wav::interleaved;
use mp3lame_encoder::{Bitrate, Builder, DualPcm, FlushGap, MonoPcm, Quality, VbrMode};
use ogg::writing::{PacketWriteEndInfo, PacketWriter};
use std::num::{NonZeroU8, NonZeroU32};
use vorbis_rs::{VorbisBitrateManagementStrategy, VorbisEncoderBuilder};

/// The bit rates of constant MP3s, in kbps, from the lowest.
pub const MP3_RATES: [Bitrate; 16] = [
    Bitrate::Kbps8,
    Bitrate::Kbps16,
    Bitrate::Kbps24,
    Bitrate::Kbps32,
    Bitrate::Kbps40,
    Bitrate::Kbps48,
    Bitrate::Kbps64,
    Bitrate::Kbps80,
    Bitrate::Kbps96,
    Bitrate::Kbps112,
    Bitrate::Kbps128,
    Bitrate::Kbps160,
    Bitrate::Kbps192,
    Bitrate::Kbps224,
    Bitrate::Kbps256,
    Bitrate::Kbps320,
];

/// LAME's variable levels from 0, the best, to 9, the smallest.
const LEVELS: [Quality; 10] = [
    Quality::Best,
    Quality::SecondBest,
    Quality::NearBest,
    Quality::VeryNice,
    Quality::Nice,
    Quality::Good,
    Quality::Decent,
    Quality::Ok,
    Quality::SecondWorst,
    Quality::Worst,
];

/// The rate each variable level typically reaches, in kbps, the middle of the range its Quality
/// option shows.
const LEVEL_RATES: [u16; 10] = [240, 225, 190, 175, 165, 130, 115, 100, 85, 65];

/// How an MP3 spends its bits.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Mp3 {
    /// The same bit rate throughout, in kbps.
    Constant(u16),
    /// A variable rate at one of LAME's levels, from 0 (best) to 9.
    Variable(usize),
}

impl Mp3 {
    /// The variable level whose typical rate is nearest an average of `kbps`, which is how
    /// Average reaches its rate.
    pub fn average(kbps: usize) -> Mp3 {
        let off = |level: &usize| LEVEL_RATES[*level].abs_diff(kbps as u16);
        Mp3::Variable((0..LEVEL_RATES.len()).min_by_key(off).unwrap_or_default())
    }
}

/// An MP3 of one or two `channels` at `rate` Hz. Its first frame holds the LAME tag, which gives
/// the encoder's delay and padding, so that players drop them and play the audio's length.
pub fn mp3(channels: &[Vec<f32>], rate: u32, bits: Mp3) -> Result<Vec<u8>, String> {
    let failed = |error: &dyn std::fmt::Display| format!("The MP3 file cannot be made: {error}.");
    let mut builder = Builder::new().ok_or_else(|| failed(&"LAME did not start"))?;
    builder
        .set_num_channels(channels.len() as u8)
        .map_err(|error| failed(&error))?;
    builder
        .set_sample_rate(rate)
        .map_err(|error| failed(&error))?;
    builder
        .set_quality(Quality::NearBest)
        .map_err(|error| failed(&error))?;
    let set = match bits {
        Mp3::Constant(kbps) => {
            let found = MP3_RATES.into_iter().find(|known| *known as u16 == kbps);
            let rate = found.ok_or_else(|| failed(&format!("{kbps} kbps is not an MP3 rate")))?;
            builder.set_brate(rate)
        }
        Mp3::Variable(level) => builder
            .set_vbr_mode(VbrMode::Mtrh)
            .and_then(|()| builder.set_vbr_quality(LEVELS[level.min(LEVELS.len() - 1)])),
    };
    set.map_err(|error| failed(&error))?;
    let mut encoder = builder.build().map_err(|error| failed(&error))?;
    let frames = channels.first().map_or(0, Vec::len);
    let mut file = Vec::with_capacity(mp3lame_encoder::max_required_buffer_size(frames));
    let encoded = match channels {
        [mono] => encoder.encode_to_vec(MonoPcm(mono), &mut file),
        [left, right, ..] => encoder.encode_to_vec(DualPcm { left, right }, &mut file),
        [] => Ok(0),
    };
    encoded.map_err(|error| failed(&error))?;
    file.reserve(7200);
    let flushed = encoder.flush_to_vec::<FlushGap>(&mut file);
    flushed.map_err(|error| failed(&error))?;
    // LAME leaves the first frame blank for the tag, which it can only write once it is done.
    let mut tag = Vec::with_capacity(encoder.lame_tag_size());
    if let Some(size) = encoder.lame_tag_encode_to_vec(&mut tag) {
        file[..size.get()].copy_from_slice(&tag);
    }
    Ok(file)
}

/// An Ogg Vorbis file of `channels` at `rate` Hz, at a quality from 0 to 10.
pub fn vorbis(channels: &[Vec<f32>], rate: u32, quality: usize) -> Result<Vec<u8>, String> {
    let failed =
        |error: &dyn std::fmt::Display| format!("The Ogg Vorbis file cannot be made: {error}.");
    let sampling = NonZeroU32::new(rate).ok_or_else(|| failed(&"the rate is 0 Hz"))?;
    let count = NonZeroU8::new(channels.len() as u8).ok_or_else(|| failed(&"it has no channel"))?;
    let mut builder =
        VorbisEncoderBuilder::new_with_serial(sampling, count, Vec::new(), SERIAL as i32);
    let target_quality = quality as f32 / 10.0;
    builder.bitrate_management_strategy(VorbisBitrateManagementStrategy::QualityVbr {
        target_quality,
    });
    let mut encoder = builder.build().map_err(|error| failed(&error))?;
    encoder
        .encode_audio_block(channels)
        .map_err(|error| failed(&error))?;
    encoder.finish().map_err(|error| failed(&error))
}

/// The rate Opus codes at, in Hz.
pub const OPUS_RATE: u32 = 48_000;

/// The samples per channel of each Opus packet: 20 ms.
const OPUS_FRAME: usize = 960;

/// The serial number of the one logical stream in an Ogg file.
const SERIAL: u32 = 0x5375_6974;

/// An Ogg Opus file of one or two `channels` at 48 kHz, coded at `kbps`. Its header gives the
/// encoder's delay as the pre-skip, and its last page the audio's end, so that players drop the
/// delay and the padding of the last packet.
pub fn opus(channels: &[Vec<f32>], kbps: usize) -> Result<Vec<u8>, String> {
    let failed = |error: &dyn std::fmt::Display| format!("The Opus file cannot be made: {error}.");
    let count = channels.len().clamp(1, 2);
    let layout = [opus::Channels::Mono, opus::Channels::Stereo][count - 1];
    let encoder = opus::Encoder::new(OPUS_RATE, layout, opus::Application::Audio);
    let mut encoder = encoder.map_err(|error| failed(&error))?;
    let bitrate = opus::Bitrate::Bits(kbps as i32 * 1000);
    encoder
        .set_bitrate(bitrate)
        .map_err(|error| failed(&error))?;
    let skip = encoder.get_lookahead().map_err(|error| failed(&error))? as usize;
    let end = channels.first().map_or(0, Vec::len) + skip;
    let mut samples: Vec<f32> = interleaved(channels).map(|sample| sample as f32).collect();
    // The delay's worth of silence more, so that the decoder gives every sample, then up to a
    // whole packet.
    samples.resize(end.next_multiple_of(OPUS_FRAME) * count, 0.0);
    let mut writer = PacketWriter::new(Vec::new());
    let mut write = |packet: Vec<u8>, info, granule: usize| {
        let written = writer.write_packet(packet, SERIAL, info, granule as u64);
        written.map_err(|error| failed(&error))
    };
    write(opus_head(count, skip), PacketWriteEndInfo::EndPage, 0)?;
    write(opus_tags(), PacketWriteEndInfo::EndPage, 0)?;
    let packets = samples.chunks(OPUS_FRAME * count).enumerate();
    for (index, frame) in packets {
        let packet = encoder
            .encode_vec_float(frame, 4000)
            .map_err(|error| failed(&error))?;
        let reached = ((index + 1) * OPUS_FRAME).min(end);
        let last = reached == end;
        let info = [
            PacketWriteEndInfo::NormalPacket,
            PacketWriteEndInfo::EndStream,
        ];
        write(packet, info[usize::from(last)], reached)?;
    }
    Ok(writer.into_inner())
}

/// The identification header of an Ogg Opus stream of `count` channels, which skips `skip`
/// samples at the start.
fn opus_head(count: usize, skip: usize) -> Vec<u8> {
    let mut head = b"OpusHead".to_vec();
    head.extend([1, count as u8]);
    head.extend((skip as u16).to_le_bytes());
    head.extend(OPUS_RATE.to_le_bytes());
    // An output gain of 0 dB, and channel mapping family 0: mono or stereo.
    head.extend([0, 0, 0]);
    head
}

/// The comment header of an Ogg Opus stream: the encoder's name and no comments.
fn opus_tags() -> Vec<u8> {
    let vendor = opus::version();
    let mut tags = b"OpusTags".to_vec();
    tags.extend((vendor.len() as u32).to_le_bytes());
    tags.extend(vendor.as_bytes());
    tags.extend(0u32.to_le_bytes());
    tags
}
