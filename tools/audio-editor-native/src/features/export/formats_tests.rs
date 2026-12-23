use super::aiff::extended;
use super::formats::mp3_bits;
use super::lossy::Mp3;
use super::tests::{save, session};
use super::{COMMANDS, ExportDialog};
use crate::model::session::Session;
use crate::shared::signal::{self, frequency, peak, rms, sines};
use crate::shared::{dither::dithered, json::Json};
use std::io::Cursor;
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{Decoder, DecoderOptions};
use symphonia::core::formats::{FormatOptions, FormatReader};
use symphonia::core::io::MediaSourceStream;
use symphonia::default::codecs::MpaDecoder;
use symphonia::default::formats::MpaReader;

/// A session of one track holding a second of a 440 Hz tone at 44,100 Hz peaking at 0.25.
fn tone() -> Session {
    signal::session(&COMMANDS, &sines(&[440.0]))
}

/// The file `options` save, and the name save resolves with.
fn exported(session: &mut Session, file: &str, options: &str) -> (Json, Vec<u8>) {
    let (name, path) = save(session, file, options).unwrap();
    (name, std::fs::read(path).unwrap())
}

/// The middle half of a second of `samples` at 44,100 Hz, which holds the 440 Hz tone.
fn plays_the_tone(samples: &[f32]) -> Vec<f32> {
    let middle = samples[11_025..33_075].to_vec();
    assert!(
        (frequency(&middle) - 440.0).abs() < 5.0,
        "{}",
        frequency(&middle)
    );
    middle
}

#[test]
fn a_default_name_takes_the_format_s_extension() {
    let mut session = tone();
    for format in ["aiff", "flac", "mp3", "ogg", "opus"] {
        let options = format!(r#"{{"format": "{format}"}}"#);
        let (name, _) = exported(&mut session, format, &options);
        assert_eq!(name, Json::from(format!("chord.{format}").as_str()));
    }
}

#[test]
fn aiff_stores_big_endian_samples_after_its_common_chunk() {
    let mut session = session(vec![vec![vec![0.5, -0.25, 0.0]]]);
    let (_, file) = exported(
        &mut session,
        "tone.aiff",
        r#"{"format": "aiff", "encoding": "pcm16"}"#,
    );
    assert_eq!(
        (&file[..4], &file[8..12], &file[12..16]),
        (&b"FORM"[..], &b"AIFF"[..], &b"COMM"[..])
    );
    // One channel, three frames of 16 bits, at 10 Hz.
    assert_eq!(&file[20..28], &[0, 1, 0, 0, 0, 3, 0, 16]);
    assert_eq!(&file[28..38], &extended(10));
    assert_eq!(&file[38..42], b"SSND");
    assert_eq!(&file[54..], &[0x40, 0x00, 0xE0, 0x00, 0x00, 0x00]);
}

#[test]
fn aiff_floats_and_8_bit_samples_follow_aiff_c_and_signed_bytes() {
    let mut session = session(vec![vec![vec![0.5, -0.5]]]);
    let (_, file) = exported(
        &mut session,
        "float.aiff",
        r#"{"format": "aiff", "encoding": "float32"}"#,
    );
    assert_eq!((&file[8..12], &file[12..16]), (&b"AIFC"[..], &b"FVER"[..]));
    assert_eq!(&file[file.len() - 8..], &[0x3F, 0, 0, 0, 0xBF, 0, 0, 0]);
    let (_, file) = exported(
        &mut session,
        "byte.aiff",
        r#"{"format": "aiff", "encoding": "pcm8"}"#,
    );
    assert_eq!(&file[file.len() - 2..], &[0x40, 0xC0]);
    let wav = save(
        &mut session,
        "bad.aiff",
        r#"{"format": "aiff", "encoding": "ulaw"}"#,
    );
    assert_eq!(wav.unwrap_err(), "ulaw is not an encoding of AIFF files.");
}

#[test]
fn extended_rates_are_80_bit_floats() {
    assert_eq!(extended(44_100), [0x40, 0x0E, 0xAC, 0x44, 0, 0, 0, 0, 0, 0]);
    assert_eq!(extended(1), [0x3F, 0xFF, 0x80, 0, 0, 0, 0, 0, 0, 0]);
}

#[test]
fn flac_decodes_to_the_same_samples_at_every_level_and_depth() {
    let mut session = tone();
    let undithered = Json::parse(r#"{"highQualityDither": "none"}"#).unwrap();
    session.project.preferences.change(&undithered).unwrap();
    let tone = sines(&[440.0]);
    for options in [
        r#"{"format": "flac"}"#,
        r#"{"format": "flac", "level": 0, "bitDepth": 24}"#,
    ] {
        let (_, file) = exported(&mut session, "tone.flac", options);
        let mut reader = claxon::FlacReader::new(Cursor::new(file)).unwrap();
        let info = reader.streaminfo();
        let full = 2f32.powi(info.bits_per_sample as i32 - 1);
        let expected = tone.iter().map(|sample| (sample * full).round() as i32);
        let expected: Vec<i32> = expected.collect();
        let samples: Vec<i32> = reader.samples().map(Result::unwrap).collect();
        assert_eq!((info.sample_rate, info.channels), (44_100, 1));
        assert_eq!(samples, expected, "{options}");
    }
    let depth = save(
        &mut session,
        "bad.flac",
        r#"{"format": "flac", "bitDepth": 20}"#,
    );
    assert_eq!(depth.unwrap_err(), "FLAC files cannot hold 20-bit samples.");
}

#[test]
fn a_constant_mp3_carries_its_lame_tag_and_plays_the_tone() {
    let mut session = tone();
    let options = r#"{"format": "mp3", "bitrateMode": "constant", "bitrate": 128}"#;
    let (_, file) = exported(&mut session, "tone.mp3", options);
    let first = &file[..417];
    assert!(
        first.windows(4).any(|word| word == b"Info")
            && first.windows(4).any(|word| word == b"LAME")
    );
    let source = MediaSourceStream::new(Box::new(Cursor::new(file)), Default::default());
    let mut reader = MpaReader::try_new(source, &FormatOptions::default()).unwrap();
    let parameters = &reader.default_track().unwrap().codec_params;
    let mut decoder = MpaDecoder::try_new(parameters, &DecoderOptions::default()).unwrap();
    let mut samples = Vec::new();
    while let Ok(packet) = reader.next_packet() {
        // The third byte of a frame starts with its bit rate, the tenth of which is 128 kbps.
        assert_eq!(packet.data[2] >> 4, 9);
        let decoded = decoder.decode(&packet).unwrap();
        let spec = *decoded.spec();
        assert_eq!((spec.rate, spec.channels.count()), (44_100, 1));
        let mut frame = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
        frame.copy_interleaved_ref(decoded);
        samples.extend_from_slice(frame.samples());
    }
    let middle = plays_the_tone(&samples);
    assert!((peak(&middle) - 0.25).abs() < 0.02, "{}", peak(&middle));
}

#[test]
fn mp3_modes_choose_a_rate_or_a_variable_level() {
    let bits = |options: &str| mp3_bits(&Json::parse(options).unwrap());
    assert_eq!(bits("{}"), Ok(Mp3::Variable(2)));
    assert_eq!(bits(r#"{"quality": 0}"#), Ok(Mp3::Constant(320)));
    assert_eq!(
        bits(r#"{"bitrateMode": "variable", "quality": 9}"#),
        Ok(Mp3::Variable(9))
    );
    assert_eq!(bits(r#"{"bitrateMode": "average"}"#), Ok(Mp3::Variable(5)));
    assert_eq!(
        bits(r#"{"bitrateMode": "average", "bitrate": 320}"#),
        Ok(Mp3::Variable(0))
    );
    assert_eq!(
        bits(r#"{"bitrateMode": "constant"}"#),
        Ok(Mp3::Constant(128))
    );
    let mode = bits(r#"{"bitrateMode": "free"}"#);
    assert_eq!(
        mode.unwrap_err(),
        "free is not a bit rate mode of MP3 files."
    );
    let mut session = tone();
    let rate = save(
        &mut session,
        "bad.mp3",
        r#"{"format": "mp3", "bitrateMode": "constant", "bitrate": 100}"#,
    );
    assert_eq!(
        rate.unwrap_err(),
        "The MP3 file cannot be made: 100 kbps is not an MP3 rate."
    );
}

#[test]
fn ogg_vorbis_plays_the_tone_at_its_rate() {
    let mut session = tone();
    let (_, file) = exported(
        &mut session,
        "tone.ogg",
        r#"{"format": "ogg", "quality": 3}"#,
    );
    let mut reader = lewton::inside_ogg::OggStreamReader::new(Cursor::new(file)).unwrap();
    assert_eq!(
        (
            reader.ident_hdr.audio_sample_rate,
            reader.ident_hdr.audio_channels
        ),
        (44_100, 1)
    );
    let mut samples = Vec::new();
    while let Some(packet) = reader.read_dec_packet_itl().unwrap() {
        samples.extend(packet.iter().map(|sample| f32::from(*sample) / 32768.0));
    }
    let middle = plays_the_tone(&samples);
    // A sine peaking at 0.25 has an RMS of -15.05 dB.
    assert!((rms(&middle) + 15.05).abs() < 0.5, "{}", rms(&middle));
}

#[test]
fn opus_is_at_48_khz_and_its_last_page_ends_the_audio() {
    let mut session = tone();
    let (_, file) = exported(
        &mut session,
        "tone.opus",
        r#"{"format": "opus", "bitrate": 64}"#,
    );
    let mut reader = ogg::PacketReader::new(Cursor::new(file));
    let head = reader.read_packet_expected().unwrap();
    assert_eq!(&head.data[..10], b"OpusHead\x01\x01");
    let skip = u16::from_le_bytes([head.data[10], head.data[11]]);
    assert_eq!(&head.data[12..16], &48_000u32.to_le_bytes());
    assert_eq!(
        &reader.read_packet_expected().unwrap().data[..8],
        b"OpusTags"
    );
    let mut decoder = opus::Decoder::new(48_000, opus::Channels::Mono).unwrap();
    let (mut samples, mut last) = (Vec::new(), None);
    while let Some(packet) = reader.read_packet().unwrap() {
        let mut decoded = vec![0.0; 5760];
        let count = decoder
            .decode_float(&packet.data, &mut decoded, false)
            .unwrap();
        samples.extend(&decoded[..count]);
        last = Some((packet.absgp_page(), packet.last_in_stream()));
    }
    assert_eq!(last, Some((u64::from(skip) + 48_000, true)));
    let middle = &samples[12_000..36_000];
    // frequency() counts at 44,100 Hz.
    let hertz = frequency(middle) * 48_000.0 / 44_100.0;
    assert!((hertz - 440.0).abs() < 5.0, "{hertz}");
}

#[test]
fn the_dialog_exports_wav_with_its_encoding_by_default() {
    let session = tone();
    let (_, args) = ExportDialog::new(&session.project, Some("/tmp")).request();
    let options = args.get("options").unwrap();
    assert_eq!(options.get("format"), Some(&Json::from("wav")));
    assert_eq!(options.get("encoding"), Some(&Json::from("pcm16")));
}

#[test]
fn dither_rounds_to_steps_and_leaves_samples_already_on_one() {
    let samples = vec![vec![0.0, 0.5, 0.123_456, -0.654_321, 0.25]];
    for kind in ["rectangle", "triangle", "shaped"] {
        let dithered = &dithered(&samples, Some(16), kind)[0];
        let steps: Vec<f32> = dithered.iter().map(|sample| sample * 32768.0).collect();
        assert!(steps.iter().all(|step| step.fract() == 0.0), "{kind}");
        assert_eq!([dithered[0], dithered[1], dithered[4]], [0.0, 0.5, 0.25]);
        let moved = |(after, before): (&f32, &f32)| ((after - before) * 32768.0).abs();
        let most = dithered
            .iter()
            .zip(&samples[0])
            .map(moved)
            .fold(0.0, f32::max);
        assert!(most <= 9.0, "{kind} moved a sample {most} steps");
    }
    assert_eq!(dithered(&samples, Some(16), "none"), samples);
    assert_eq!(dithered(&samples, None, "shaped"), samples);
}
