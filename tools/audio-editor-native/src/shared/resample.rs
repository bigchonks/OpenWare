//! Resampling audio to another number of frames with band-limited interpolation, as changing its
//! speed or its sample rate does.

use rubato::audioadapter::Adapter;
use rubato::audioadapter_buffers::direct::SequentialSliceOfVecs;
use rubato::{Async, FixedAsync, Resampler, SincInterpolationParameters, WindowFunction};

/// The sample rates the track Rate menu, the Resample dialog and the Export Audio dialog offer,
/// in Hz.
pub const RATES: [u32; 13] = [
    8000, 11025, 16000, 22050, 32000, 44100, 48000, 88200, 96000, 176400, 192000, 352800, 384000,
];

/// How many frames the resampler takes at a time.
const CHUNK: usize = 1024;

/// The length of the interpolation filter, in frames.
const SINC_LENGTH: usize = 256;

/// `channels` resampled to `ratio` times as many frames, rounded, without the frequencies above
/// the lower of the two half rates: at the same rate, 2 makes the audio twice as long and an
/// octave lower.
pub fn resample(channels: &[Vec<f32>], ratio: f64) -> Vec<Vec<f32>> {
    let frames = channels.first().map_or(0, Vec::len);
    let wanted = (frames as f64 * ratio).round() as usize;
    let resampled = sinc(channels, frames, ratio).unwrap_or_default();
    let fit = |index: usize| {
        let mut samples = resampled.get(index).cloned().unwrap_or_default();
        samples.resize(wanted, 0.0);
        samples
    };
    (0..channels.len()).map(fit).collect()
}

/// `channels` of `frames` frames resampled by `ratio` with a windowed sinc filter, or None when
/// there is nothing to resample.
fn sinc(channels: &[Vec<f32>], frames: usize, ratio: f64) -> Option<Vec<Vec<f32>>> {
    let parameters = SincInterpolationParameters::new(SINC_LENGTH, WindowFunction::BlackmanHarris2);
    let (count, fixed) = (channels.len(), FixedAsync::Input);
    let resampler = Async::<f32>::new_sinc(ratio, 1.0, &parameters, CHUNK, count, fixed);
    let input = SequentialSliceOfVecs::new(channels, count, frames).ok()?;
    let output = resampler.ok()?.process_all(&input, frames, None).ok()?;
    let channel = |index: usize| {
        let sample = |frame: usize| output.read_sample(index, frame).unwrap_or_default();
        (0..output.frames()).map(sample).collect()
    };
    Some((0..count).map(channel).collect())
}
