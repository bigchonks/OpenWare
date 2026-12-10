//! Reading AIFF and AIFF-C files: an IFF FORM whose COMM chunk describes the sound and whose SSND
//! chunk holds its frames.

use crate::shared::decode::{self, Audio};

/// How an AIFF-C file stores its samples, by its compression type; plain AIFF is big-endian PCM.
#[derive(Clone, Copy)]
enum Encoding {
    BigEndian,
    LittleEndian,
    Float,
}

/// An AIFF or AIFF-C file's audio, scaled so that full scale is 1; None for another file, or for
/// a compressed AIFF-C one.
pub fn read(bytes: &[u8]) -> Option<Audio> {
    let compressed = match bytes.get(8..12)? {
        b"AIFF" => false,
        b"AIFC" => true,
        _ => return None,
    };
    let common = chunk(bytes, b"COMM")?;
    let sound = chunk(bytes, b"SSND")?;
    let count = usize::from(u16::from_be_bytes([*common.first()?, *common.get(1)?]));
    let bits = u16::from_be_bytes([*common.get(6)?, *common.get(7)?]);
    let rate = extended(common.get(8..18)?)?;
    let encoding = if compressed {
        encoding(common.get(18..22)?)?
    } else {
        Encoding::BigEndian
    };
    let offset = usize::try_from(be_u32(sound.get(..4)?)).ok()?;
    let data = sound.get(8 + offset..)?;
    let samples = samples(data, bits, encoding)?;
    decode::interleaved_audio(rate, count, samples)
}

/// The body of the first chunk with `id` after the FORM header.
fn chunk<'a>(bytes: &'a [u8], id: &[u8]) -> Option<&'a [u8]> {
    let mut rest = bytes.get(12..)?;
    while rest.len() >= 8 {
        let size = usize::try_from(be_u32(&rest[4..8])).ok()?;
        let end = (8 + size).min(rest.len());
        if &rest[..4] == id {
            return rest.get(8..end);
        }
        rest = rest.get(end + size % 2..).unwrap_or_default();
    }
    None
}

fn encoding(compression: &[u8]) -> Option<Encoding> {
    match compression {
        b"NONE" | b"twos" => Some(Encoding::BigEndian),
        b"sowt" => Some(Encoding::LittleEndian),
        b"fl32" | b"FL32" => Some(Encoding::Float),
        _ => None,
    }
}

/// Every sample in file order, from samples of `bits` bits stored in whole bytes.
fn samples(data: &[u8], bits: u16, encoding: Encoding) -> Option<Vec<f32>> {
    let width = usize::from(bits.div_ceil(8));
    if width == 0 || width > 4 {
        return None;
    }
    let full_scale = 2f32.powi(i32::try_from(width * 8).ok()? - 1);
    let sample = |bytes: &[u8]| {
        let mut word = [0; 4];
        match encoding {
            Encoding::Float => return f32::from_be_bytes(bytes.try_into().unwrap_or_default()),
            Encoding::BigEndian => word[..width].copy_from_slice(bytes),
            Encoding::LittleEndian => word[..width]
                .iter_mut()
                .rev()
                .zip(bytes)
                .for_each(|(to, from)| *to = *from),
        }
        (i32::from_be_bytes(word) >> (32 - 8 * width)) as f32 / full_scale
    };
    Some(data.chunks_exact(width).map(sample).collect())
}

fn be_u32(bytes: &[u8]) -> u32 {
    u32::from_be_bytes(bytes.try_into().unwrap_or_default())
}

/// The sample rate written as an 80-bit IEEE 754 extended number, as AIFF stores it.
fn extended(bytes: &[u8]) -> Option<u32> {
    let exponent = i32::from(u16::from_be_bytes([bytes[0], bytes[1]]) & 0x7fff) - 16383;
    let mantissa = u64::from_be_bytes(bytes.get(2..10)?.try_into().ok()?);
    let rate = mantissa as f64 * 2f64.powi(exponent - 63);
    (rate >= 1.0 && rate < f64::from(u32::MAX)).then(|| rate.round() as u32)
}
