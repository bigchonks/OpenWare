//! Normalize, which removes DC offset and scales the selected audio so its peak reaches a level
//! (audio.normalize).
//! Also Loudness Normalization (audio.loudness), to a loudness or RMS level.

#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Process, checked, number};
use crate::model::project::Track;
use crate::model::session::Command;
use crate::shared::dynamics::gain;
use crate::shared::filter::{Pass, Section, filter};
use crate::shared::json::Json;

/// Normalize, in Effect > Volume and Compression; its dialog applies it.
pub const NORMALIZE: Effect = Effect {
    name: "Normalize",
    command: "effect.normalize",
    group: "Volume and Compression",
    fields: &[
        Field::switch(
            "removeDcOffset",
            "Remove DC offset (center on 0.0 vertically)",
        )
        .at(1.0),
        Field::switch("normalizePeakAmplitude", "Normalize peak amplitude to").at(1.0),
        Field::number("peakAmplitude", "Peak amplitude (dB)", (-145.0, 0.0))
            .at(-1.0)
            .plain(),
        Field::switch(
            "normalizeStereoChannelsIndependently",
            "Normalize stereo channels independently",
        ),
    ],
    opening: |_, _| {},
    follow: |_, _, _| {},
    refuses: |_, _| None,
    enables: |_, _| true,
    process: Process::Track(normalize),
    note: None,
    steps: &[],
    unready: |_| None,
    reports: |_, _| None,
    factory: Vec::new,
};

pub const COMMANDS: [Command; 2] = [
    Command::applies(&NORMALIZE),
    Command::applies(&LOUDNESS_NORMALIZATION),
];

const MEASURES: [(&str, &str); 2] = [("Perceived loudness", "perceived-loudness"), ("RMS", "rms")];

/// Effect > Volume and Compression.
pub const LOUDNESS_NORMALIZATION: Effect = Effect {
    fields: &[
        Field::choice("normalize", "Normalize", &MEASURES),
        Field::number("target", "Target", (-145.0, 0.0))
            .at(-23.0)
            .plain(),
        Field::switch(
            "normalizeStereoChannelsIndependently",
            "Normalize stereo channels independently",
        ),
        Field::switch(
            "treatMonoAsDualMono",
            "Treat mono as dual-mono (recommended)",
        )
        .at(1.0),
    ],
    ..Effect::immediate(
        "Loudness Normalization",
        "effect.loudness-normalization",
        "Volume and Compression",
        Process::Channels(normalize_loudness),
    )
};

/// Scales to Target (LUFS or RMS dB), jointly or per channel.
fn normalize_loudness(channels: &mut [Vec<f32>], settings: &Json, rate: f64) {
    let dual = channels.len() == 1 && checked(settings, "treatMonoAsDualMono");
    let weight = if dual { 2.0 } else { 1.0 };
    let rms = settings.get("normalize").and_then(Json::as_str) == Some("rms");
    let level = |group: &[Vec<f32>]| match rms {
        true => 10.0 * mean(group.iter().map(|samples| mean_square(samples))).log10(),
        false => loudness(group, rate, weight),
    };
    let alone = checked(settings, "normalizeStereoChannelsIndependently");
    let size = if alone { 1 } else { channels.len().max(1) };
    for group in channels.chunks_mut(size) {
        let change = Some(number(settings, "target") - level(group));
        let raise = change.filter(|change| change.is_finite()).map_or(1.0, gain);
        let samples = group.iter_mut().flatten();
        samples.for_each(|sample| *sample = (f64::from(*sample) * raise) as f32);
    }
}

/// Mean square, 0 for none.
fn mean_square(samples: &[f32]) -> f64 {
    let sum: f64 = samples.iter().map(|&x| f64::from(x).powi(2)).sum();
    sum / samples.len().max(1) as f64
}

/// Mean, NaN for none.
fn mean(values: impl Iterator<Item = f64>) -> f64 {
    let (sum, count) = values.fold((0.0, 0.0), |(sum, count), each| (sum + each, count + 1.0));
    sum / count
}

/// LUFS of a K-weighted mean power.
fn lufs(power: f64) -> f64 {
    -0.691 + 10.0 * power.log10()
}

/// EBU R 128 integrated loudness (LUFS), channels × `weight`.
fn loudness(channels: &[Vec<f32>], rate: f64, weight: f64) -> f64 {
    let stages = [
        Section::shelf(Pass::High, 1681.97, 4.0, rate),
        Section::second_order(Pass::High, 38.135, 0.5003, rate),
    ];
    let weighted: Vec<Vec<f32>> = channels
        .iter()
        .map(|samples| {
            let mut samples = samples.clone();
            filter(&stages, &mut samples);
            samples
        })
        .collect();
    let (block, step) = ((0.4 * rate).round() as usize, (0.1 * rate).round() as usize);
    let frames = channels.first().map_or(0, Vec::len);
    let power = |index: usize| {
        let span = (index * step).min(frames)..(index * step + block).min(frames);
        let each = weighted
            .iter()
            .map(|samples| mean_square(&samples[span.clone()]));
        weight * each.sum::<f64>()
    };
    let blocks = (0..frames.saturating_sub(block) / step.max(1) + 1).map(power);
    let powers: Vec<f64> = blocks.filter(|power| lufs(*power) > -70.0).collect();
    let gate = lufs(mean(powers.iter().copied())) - 10.0;
    lufs(mean(powers.into_iter().filter(|power| lufs(*power) > gate)))
}

/// Centres each channel of the track's audio from `start` to `end` on 0.0, then scales it so its
/// peak reaches Peak amplitude (dB), as the settings ask.
fn normalize(track: &mut Track, (start, end): (f64, f64), settings: &Json) {
    let piece = track.copy(start, end);
    let offsets = offsets(&piece, checked(settings, "removeDcOffset"));
    let gains = gains(&piece, &offsets, settings);
    track.change_samples(start, end, |samples, _, channel| {
        let (offset, gain) = (offsets[channel], gains[channel]);
        samples
            .iter_mut()
            .for_each(|sample| *sample = (*sample - offset) * gain);
    });
}

/// The samples of one channel of `piece`'s clips, in time order.
fn channel(piece: &Track, index: usize) -> impl Iterator<Item = f32> + '_ {
    let clips = piece.clips.iter();
    clips.flat_map(move |clip| clip.channels[index].iter().copied())
}

/// The average of each channel of `piece`, which centring takes away; 0 for each unless `centre`.
fn offsets(piece: &Track, centre: bool) -> Vec<f32> {
    let average = |index| {
        let add = |(sum, count), sample| (sum + f64::from(sample), count + 1.0);
        let (sum, count) = channel(piece, index).fold((0.0, 0.0), add);
        let average = if count > 0.0 { sum / count } else { 0.0 };
        if centre { average as f32 } else { 0.0 }
    };
    (0..piece.channels).map(average).collect()
}

/// The gain that brings each channel of `piece`, less its offset, to Peak amplitude (dB): one for
/// the whole track from its highest peak, unless Normalize stereo channels independently gives
/// each channel its own. 1 for silence, or while Normalize peak amplitude to is unchecked.
fn gains(piece: &Track, offsets: &[f32], settings: &Json) -> Vec<f32> {
    let peak = |index: usize| {
        let distances = channel(piece, index).map(|sample| (sample - offsets[index]).abs());
        distances.fold(0.0, f32::max)
    };
    let peaks: Vec<f32> = (0..piece.channels).map(peak).collect();
    let highest = peaks.iter().copied().fold(0.0, f32::max);
    let alone = checked(settings, "normalizeStereoChannelsIndependently");
    let scales = checked(settings, "normalizePeakAmplitude");
    let target = 10_f64.powf(number(settings, "peakAmplitude") / 20.0) as f32;
    let gain = |peak: f32| {
        let peak = if alone { peak } else { highest };
        if scales && peak > 0.0 {
            target / peak
        } else {
            1.0
        }
    };
    peaks.into_iter().map(gain).collect()
}
