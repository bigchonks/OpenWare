//! Writing audio as an AIFF file, the AIFF (Apple/SGI) header of Other uncompressed files, in each
//! encoding it stores samples in.

use super::wav::{Encoding, encoding, stored};

/// The encodings of AIFF files, the default, Signed 16-bit PCM, first. The float ones need the
/// AIFF-C form of the file.
pub const AIFF_ENCODINGS: [Encoding; 5] = [
    encoding("pcm16", "Signed 16-bit PCM", 1, 16),
    encoding("pcm24", "Signed 24-bit PCM", 1, 24),
    encoding("pcm32", "Signed 32-bit PCM", 1, 32),
    encoding("pcm8", "Signed 8-bit PCM", 1, 8),
    encoding("float32", "32-bit float", 3, 32),
];

/// An AIFF file of `channels`, one list of samples per channel, at `rate` Hz, stored big-endian
/// as `encoding`; floats make it AIFF-C, with the compression type fl32.
pub fn aiff(channels: &[Vec<f32>], rate: u32, encoding: &Encoding) -> Vec<u8> {
    let mut data = stored(channels, encoding);
    data.chunks_exact_mut(usize::from(encoding.bits / 8))
        .for_each(<[u8]>::reverse);
    if encoding.bits == 8 {
        // The WAV samples are unsigned; AIFF's are signed.
        data.iter_mut().for_each(|byte| *byte ^= 0x80);
    }
    let frames = channels.first().map_or(0, Vec::len) as u32;
    let count = (channels.len() as u16).to_be_bytes();
    let mut comm = [
        &count[..],
        &frames.to_be_bytes(),
        &encoding.bits.to_be_bytes(),
    ]
    .concat();
    comm.extend(extended(rate));
    let float = encoding.tag == 3;
    let mut chunks = Vec::from(if float { *b"AIFC" } else { *b"AIFF" });
    if float {
        // The version of AIFF-C the file follows, then the compression type with an empty name.
        chunks.extend(chunk(b"FVER", &0xA280_5140u32.to_be_bytes()));
        comm.extend(b"fl32\0\0");
    }
    chunks.extend(chunk(b"COMM", &comm));
    // The sound data starts at offset 0, in blocks of no fixed size.
    chunks.extend(chunk(b"SSND", &[&[0; 8][..], &data].concat()));
    [&b"FORM"[..], &(chunks.len() as u32).to_be_bytes(), &chunks].concat()
}

/// A chunk of `body` named `id`, padded to an even length.
fn chunk(id: &[u8; 4], body: &[u8]) -> Vec<u8> {
    let mut chunk = [&id[..], &(body.len() as u32).to_be_bytes(), body].concat();
    chunk.resize(chunk.len().next_multiple_of(2), 0);
    chunk
}

/// `rate` as an IEEE 754 80-bit extended float, as AIFF stores its sample rate.
pub(super) fn extended(rate: u32) -> [u8; 10] {
    let rate = u64::from(rate.max(1));
    let shift = rate.leading_zeros();
    let exponent = (16383 + 63 - shift) as u16;
    let mut bytes = [0; 10];
    bytes[..2].copy_from_slice(&exponent.to_be_bytes());
    bytes[2..].copy_from_slice(&(rate << shift).to_be_bytes());
    bytes
}
