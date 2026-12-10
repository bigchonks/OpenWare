//! Reading audio files into samples.

use hound::{SampleFormat, WavReader};
use std::io::Cursor;

/// A file's audio: its sample rate, and its samples from -1 to 1, one list per channel.
pub struct Audio {
    pub rate: u32,
    pub channels: Vec<Vec<f32>>,
}

/// The audio of `count` channels whose samples come in file order, one frame after another; None
/// for no channels.
pub fn interleaved_audio(rate: u32, count: usize, samples: Vec<f32>) -> Option<Audio> {
    if count == 0 {
        return None;
    }
    let mut channels = vec![Vec::with_capacity(samples.len() / count); count];
    for (index, sample) in samples.into_iter().enumerate() {
        channels[index % count].push(sample);
    }
    Some(Audio { rate, channels })
}

/// A WAV file's audio, or None when the bytes are not one.
pub fn wav(bytes: &[u8]) -> Option<Audio> {
    let reader = WavReader::new(Cursor::new(bytes)).ok()?;
    let spec = reader.spec();
    let samples = interleaved(reader)?;
    interleaved_audio(spec.sample_rate, usize::from(spec.channels), samples)
}

/// Every sample in file order, scaled so that full scale is 1.
fn interleaved(mut reader: WavReader<Cursor<&[u8]>>) -> Option<Vec<f32>> {
    let spec = reader.spec();
    match spec.sample_format {
        SampleFormat::Float => reader.samples::<f32>().collect::<Result<_, _>>().ok(),
        SampleFormat::Int => {
            let full_scale = 2f32.powi(i32::from(spec.bits_per_sample) - 1);
            let samples = reader
                .samples::<i32>()
                .map(|sample| sample.map(|value| value as f32 / full_scale));
            samples.collect::<Result<_, _>>().ok()
        }
    }
}
