//! What a track's spectrogram shows at a time: the level of each pixel row of its picture, from
//! a windowed Fourier transform of the audio around that time.

use crate::model::project::{Clip, Track};
use crate::model::spectrogram::{FrequencyScale, Settings};
use crate::shared::spectrum::{analyse, window_shape};
use realfft::{RealFftPlanner, RealToComplex, num_complex::Complex};
use std::f64::consts::TAU;
use std::sync::Arc;

/// The power a level in dB is read from where there is no sound at all.
const SILENCE: f64 = 1e-20;

/// Enhanced Autocorrelation among Frequency Analysis's algorithms, which Pitch (EAC) shows.
const ENHANCED_AUTOCORRELATION: usize = 3;

/// The frequencies one pixel row of the picture covers, and the High boost it gets.
#[derive(Clone, Copy, Debug)]
struct Row {
    low: f64,
    high: f64,
    middle: f64,
    boost: f64,
}

/// Turns the audio of a track around a time into the levels of its spectrogram's pixel rows, with
/// the track's settings as they were when it was made.
#[derive(Clone)]
pub struct Analyser {
    settings: Settings,
    rate: f64,
    /// The window's shape, window_size long.
    window: Vec<f64>,
    /// How fast the window changes from one sample to the next, which Reassignment uses.
    slope: Vec<f64>,
    /// The transform of the window padded with zeros by the zero padding factor.
    plan: Arc<dyn RealToComplex<f64>>,
    /// The pixel rows, bottom first.
    rows: Vec<Row>,
    /// What a bin's power is multiplied by, so that a full-scale sine reads 0 dB.
    norm: f64,
}

impl Analyser {
    /// The analyser of `track`'s spectrogram drawn `rows` pixel rows high.
    pub fn new(track: &Track, rows: usize) -> Analyser {
        let settings = Settings::read(&track.spectrogram);
        let size = settings.window_size;
        let x = |i: usize| i as f64 / size as f64;
        let window: Vec<f64> = (0..size)
            .map(|i| window_shape(settings.window_type, x(i)))
            .collect();
        let padded = size * settings.zero_padding;
        let plan = RealFftPlanner::<f64>::new().plan_fft_forward(padded);
        let sum: f64 = window.iter().sum();
        Analyser {
            settings,
            rate: track.rate(),
            slope: slope(&window),
            norm: 4.0 / sum.max(SILENCE).powi(2),
            window,
            plan,
            rows: pixel_rows(&FrequencyScale::of(track), rows, settings.high_boost),
        }
    }

    /// The level of each pixel row, bottom first, at `time` on `channel` of `track`; None where no
    /// clip is, which the picture leaves empty.
    pub fn column(&self, track: &Track, channel: usize, time: f64) -> Option<Vec<f32>> {
        let rate = track.rate();
        let inside = |clip: &Clip| clip.start <= time && time < clip.end(rate);
        if !track.clips.iter().any(inside) {
            return None;
        }
        let samples = samples_around(track, channel, time, self.window.len());
        let spectrum = match self.settings.algorithm {
            "reassignment" => self.reassigned(&samples),
            "pitch-eac" => self.pitches(&samples),
            _ => self.frequencies(&samples),
        };
        Some(self.row_levels(&spectrum))
    }

    /// The level a row reads at most below the loudest that shows, where the picture is darkest.
    pub fn floor(&self) -> f32 {
        -(self.settings.gain + self.settings.range) as f32
    }

    /// The transform of `samples` shaped by `shape`, zero-padded to the plan's length.
    fn transform(&self, samples: &[f64], shape: &[f64]) -> Vec<Complex<f64>> {
        let mut frame = self.plan.make_input_vec();
        let shaped = samples.iter().zip(shape).map(|(sample, w)| sample * w);
        frame.iter_mut().zip(shaped).for_each(|(slot, x)| *slot = x);
        let mut bins = self.plan.make_output_vec();
        let _ = self.plan.process(&mut frame, &mut bins);
        bins
    }

    /// The frequency of the bin at `index`.
    fn bin_frequency(&self, index: usize) -> f64 {
        index as f64 * self.rate / self.plan.len() as f64
    }

    /// Frequencies: the power of each bin of the transform, with its frequency.
    fn frequencies(&self, samples: &[f64]) -> Vec<(f64, f64)> {
        let bins = self.transform(samples, &self.window);
        let power = |(index, bin): (usize, &Complex<f64>)| {
            (self.bin_frequency(index), bin.norm_sqr() * self.norm)
        };
        bins.iter().enumerate().map(power).collect()
    }

    /// Reassignment: each bin's power moved to the frequency the change of its phase gives, which
    /// sharpens the lines of steady tones.
    fn reassigned(&self, samples: &[f64]) -> Vec<(f64, f64)> {
        let bins = self.transform(samples, &self.window);
        let slopes = self.transform(samples, &self.slope);
        let mut moved = vec![0.0; bins.len()];
        let per_bin = TAU / self.plan.len() as f64;
        for (index, (bin, slope)) in bins.iter().zip(&slopes).enumerate() {
            let power = bin.norm_sqr();
            if power <= SILENCE {
                continue;
            }
            let offset = (slope * bin.conj()).im / power;
            let target = ((index as f64 * per_bin - offset) / per_bin).round();
            if (0.0..moved.len() as f64).contains(&target) {
                moved[target as usize] += power * self.norm;
            }
        }
        let point = |(index, power): (usize, f64)| (self.bin_frequency(index), power);
        moved.into_iter().enumerate().map(point).collect()
    }

    /// Pitch (EAC): the enhanced autocorrelation of the audio by the frequency of each lag, its
    /// strongest at the level of the audio itself.
    fn pitches(&self, samples: &[f64]) -> Vec<(f64, f64)> {
        let audio: Vec<f32> = samples.iter().map(|&sample| sample as f32).collect();
        let size = self.window.len();
        let lags = analyse(
            &audio,
            self.rate,
            (ENHANCED_AUTOCORRELATION, size, self.settings.window_type),
        );
        let strongest = lags.iter().map(|(_, value)| *value).fold(0.0, f64::max);
        let level = mean_square(samples, &self.window);
        let scaled =
            |(frequency, value): (f64, f64)| (frequency, value / strongest.max(SILENCE) * level);
        lags.into_iter().map(scaled).collect()
    }

    /// The level of each pixel row in dB with its High boost, kept above the floor: the strongest
    /// point of `spectrum` (frequency, power) in the row's frequencies, or the point nearest its
    /// middle when it falls between two.
    fn row_levels(&self, spectrum: &[(f64, f64)]) -> Vec<f32> {
        let floor = self.floor();
        let level = |row: &Row| {
            let power = strongest_in(spectrum, row);
            let decibels = 10.0 * power.max(SILENCE).log10() + row.boost;
            (decibels as f32).max(floor)
        };
        self.rows.iter().map(level).collect()
    }
}

/// The pixel rows of a picture `count` rows high on `scale`, bottom first, each with the High
/// boost of `boost` dB a decade at its middle, which leaves 1,000 Hz as it is.
fn pixel_rows(scale: &FrequencyScale, count: usize, boost: f64) -> Vec<Row> {
    let at = |share: f64| scale.frequency_at(share / count as f64);
    let row = |index: usize| {
        let middle = at(index as f64 + 0.5);
        Row {
            low: at(index as f64),
            high: at(index as f64 + 1.0),
            middle,
            boost: boost * (middle.max(1.0) / 1000.0).log10(),
        }
    };
    (0..count).map(row).collect()
}

/// The strongest power of `spectrum`'s points, sorted by frequency, from the row's low frequency
/// up to its high one; else the power of the point nearest its middle.
fn strongest_in(spectrum: &[(f64, f64)], row: &Row) -> f64 {
    let first = spectrum.partition_point(|(frequency, _)| *frequency < row.low);
    let last = spectrum.partition_point(|(frequency, _)| *frequency < row.high);
    if first < last {
        let inside = spectrum[first..last].iter().map(|(_, power)| *power);
        return inside.fold(0.0, f64::max);
    }
    nearest(spectrum, row.middle)
}

/// The power of the point of `spectrum` nearest `frequency`, or none without points.
fn nearest(spectrum: &[(f64, f64)], frequency: f64) -> f64 {
    let after = spectrum.partition_point(|(at, _)| *at < frequency);
    let candidates = [after.checked_sub(1), Some(after)];
    let distance = |index: &usize| (spectrum[*index].0 - frequency).abs();
    let close = candidates
        .into_iter()
        .flatten()
        .filter(|index| *index < spectrum.len());
    let closest = close.min_by(|a, b| distance(a).total_cmp(&distance(b)));
    closest.map_or(0.0, |index| spectrum[index].1)
}

/// How fast `window` changes from one sample to the next, by the central difference.
fn slope(window: &[f64]) -> Vec<f64> {
    let at = |index: Option<usize>| index.and_then(|index| window.get(index)).copied();
    let change = |index: usize| {
        let before = at(index.checked_sub(1)).unwrap_or(0.0);
        let after = at(Some(index + 1)).unwrap_or(0.0);
        (after - before) / 2.0
    };
    (0..window.len()).map(change).collect()
}

/// The mean square of `samples` shaped by `window`, as a share of the window's own.
fn mean_square(samples: &[f64], window: &[f64]) -> f64 {
    let shaped: f64 = samples
        .iter()
        .zip(window)
        .map(|(x, w)| (x * w).powi(2))
        .sum();
    let own: f64 = window.iter().map(|w| w * w).sum();
    shaped / own.max(SILENCE)
}

/// `size` samples of `channel` of `track` centred on `time`, silent where no clip is.
fn samples_around(track: &Track, channel: usize, time: f64, size: usize) -> Vec<f64> {
    let rate = track.rate();
    let first = (time * rate).round() as i64 - (size / 2) as i64;
    let mut samples = vec![0.0; size];
    for clip in &track.clips {
        let Some(audio) = clip.channels.get(channel) else {
            continue;
        };
        let offset = (clip.start * rate).round() as i64;
        let from = first.max(offset);
        let to = (first + size as i64).min(offset + audio.len() as i64);
        for frame in from..to {
            samples[(frame - first) as usize] = f64::from(audio[(frame - offset) as usize]);
        }
    }
    samples
}
