//! Writing audio as a WAV file, in each encoding a WAV file can store its samples in.

/// A way a WAV file stores its samples.
pub struct Encoding {
    /// The id save takes, as decodeAudio names it, such as pcm16.
    pub id: &'static str,
    /// The name the Encoding combobox shows, such as Signed 16-bit PCM.
    pub name: &'static str,
    /// The format tag of the fmt chunk: 1 for PCM, 3 for float, 6 for A-Law and 7 for U-Law.
    pub(super) tag: u16,
    /// The bits each sample takes.
    pub(super) bits: u16,
}

pub(super) const fn encoding(
    id: &'static str,
    name: &'static str,
    tag: u16,
    bits: u16,
) -> Encoding {
    Encoding {
        id,
        name,
        tag,
        bits,
    }
}

/// 32-bit float, which keeps every sample as it is.
pub const FLOAT32: Encoding = encoding("float32", "32-bit float", 3, 32);

/// The encodings of WAV files, the default, Signed 16-bit PCM, first.
pub const ENCODINGS: [Encoding; 8] = [
    encoding("pcm16", "Signed 16-bit PCM", 1, 16),
    encoding("pcm24", "Signed 24-bit PCM", 1, 24),
    encoding("pcm32", "Signed 32-bit PCM", 1, 32),
    encoding("pcm8u", "Unsigned 8-bit PCM", 1, 8),
    FLOAT32,
    encoding("float64", "64-bit float", 3, 64),
    encoding("ulaw", "U-Law", 7, 8),
    encoding("alaw", "A-Law", 6, 8),
];

/// A WAV file of `channels`, one list of samples per channel, at `rate` Hz, stored as `encoding`.
/// The integer encodings clip samples beyond full scale; the float ones keep them.
pub fn wav(channels: &[Vec<f32>], rate: u32, encoding: &Encoding) -> Vec<u8> {
    let mut data = stored(channels, encoding);
    let size = data.len() as u32;
    // A chunk of an odd length is padded to an even one.
    data.resize(data.len().next_multiple_of(2), 0);
    let (tag, bits, count) = (encoding.tag.into(), encoding.bits.into(), channels.len());
    let block = count as u32 * bits / 8;
    let (bytes, count) = (rate * block, count as u32);
    // The header's fields, each with its width in bytes.
    let word = |text: &[u8; 4]| (u32::from_le_bytes(*text), 4);
    let riff = [word(b"RIFF"), (36 + data.len() as u32, 4), word(b"WAVE")];
    let format = [word(b"fmt "), (16, 4), (tag, 2), (count, 2), (rate, 4)];
    let rest = [(bytes, 4), (block, 2), (bits, 2), word(b"data"), (size, 4)];
    let mut file = Vec::with_capacity(44 + data.len());
    for (value, width) in [&riff[..], &format, &rest].concat() {
        file.extend(&value.to_le_bytes()[..width]);
    }
    file.extend(data);
    file
}

/// The samples of `channels`, one list per channel, frame by frame, the left channel first.
pub(super) fn interleaved(channels: &[Vec<f32>]) -> impl Iterator<Item = f64> + '_ {
    let frames = channels.first().map_or(0, Vec::len);
    let sample = move |channel: &Vec<f32>, frame| channel.get(frame).copied().unwrap_or_default();
    (0..frames).flat_map(move |frame| {
        channels
            .iter()
            .map(move |channel| sample(channel, frame).into())
    })
}

/// The samples of `channels` interleaved and stored as `encoding` stores them, little-endian.
pub(super) fn stored(channels: &[Vec<f32>], encoding: &Encoding) -> Vec<u8> {
    let mut data = Vec::new();
    interleaved(channels).for_each(|sample| push(&mut data, sample, encoding));
    data
}

/// Writes one sample to `data` as `encoding` stores it.
fn push(data: &mut Vec<u8>, sample: f64, encoding: &Encoding) {
    match (encoding.tag, encoding.bits) {
        (3, 32) => data.extend((sample as f32).to_le_bytes()),
        (3, _) => data.extend(sample.to_le_bytes()),
        (6, _) => data.push(alaw(whole(sample, 16))),
        (7, _) => data.push(ulaw(whole(sample, 16))),
        (_, 8) => data.push((whole(sample, 8) + 128) as u8),
        (_, bits) => data.extend(&whole(sample, bits).to_le_bytes()[..usize::from(bits / 8)]),
    }
}

/// A sample as a whole number of `bits` bits, clipped to full scale.
pub(super) fn whole(sample: f64, bits: u16) -> i32 {
    let full = f64::from(1u32 << (bits - 1));
    (sample * full).round().clamp(-full, full - 1.0) as i32
}

/// A 16-bit sample in G.711 U-Law.
pub(super) fn ulaw(sample: i32) -> u8 {
    let sign: u32 = if sample < 0 { 0x80 } else { 0 };
    let magnitude = sample.unsigned_abs().min(32635) + 0x84;
    let exponent = (31 - (magnitude >> 7).leading_zeros()).min(7);
    let mantissa = (magnitude >> (exponent + 3)) & 0x0F;
    !(sign | (exponent << 4) | mantissa) as u8
}

/// A 16-bit sample in G.711 A-Law.
pub(super) fn alaw(sample: i32) -> u8 {
    let (mask, magnitude) = match sample >> 3 {
        positive @ 0.. => (0xD5, positive),
        negative => (0x55, -negative - 1),
    };
    let magnitude = magnitude.min(0xFFF) as u32;
    let segment = (32 - magnitude.leading_zeros()).saturating_sub(5);
    let mantissa = (magnitude >> segment.max(1)) & 0x0F;
    (((segment << 4) | mantissa) ^ mask) as u8
}
