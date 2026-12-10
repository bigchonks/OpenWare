//! Writing audio as a FLAC file, at a compression level and a bit depth.

use super::wav::{interleaved, whole};
use flacenc::component::BitRepr;
use flacenc::{bitsink::ByteSink, config, error::Verify, source::MemSource};

/// The block size and the highest LPC order of each level from 0 (fastest) to 8 (best), as the
/// reference encoder sets them; an order of 0 codes with fixed predictors only.
const LEVELS: [(usize, usize); 9] = [
    (1152, 0),
    (1152, 0),
    (1152, 0),
    (4096, 6),
    (4096, 8),
    (4096, 8),
    (4096, 8),
    (4096, 12),
    (4096, 12),
];

/// A FLAC file of `channels`, one list of samples per channel, at `rate` Hz, coded at `level`
/// with samples of `bits` bits, clipped at full scale.
pub fn flac(channels: &[Vec<f32>], rate: u32, level: usize, bits: u16) -> Result<Vec<u8>, String> {
    let (block, order) = LEVELS[level.min(LEVELS.len() - 1)];
    let mut settings = config::Encoder::default();
    settings.block_size = block;
    settings.multithread = false;
    settings.subframe_coding.use_lpc = order > 0;
    settings.subframe_coding.qlpc.lpc_order = order.max(1);
    let settings = settings.into_verified();
    let settings = settings.map_err(|(_, error)| failed(error))?;
    let samples: Vec<i32> = interleaved(channels)
        .map(|sample| whole(sample, bits))
        .collect();
    let source = MemSource::from_samples(&samples, channels.len(), bits.into(), rate as usize);
    let stream = flacenc::encode_with_fixed_block_size(&settings, source, block);
    let mut sink = ByteSink::new();
    stream.map_err(failed)?.write(&mut sink).map_err(failed)?;
    Ok(sink.into_inner())
}

/// The message of a FLAC export the encoder could not make.
fn failed(error: impl std::fmt::Display) -> String {
    format!("The FLAC file cannot be made: {error}.")
}
