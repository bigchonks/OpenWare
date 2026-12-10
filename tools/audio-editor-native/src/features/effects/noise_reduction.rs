//! Noise Reduction, which learns steady background noise from a stretch of just noise with Get
//! Noise Profile, then reduces it in the selected audio (audio.noise-reduction).

use crate::model::effect::{Effect, Effects, Field, Process, checked, number};
use crate::model::{process::selected_audio, project::Project};
use crate::shared::json::Json;
use realfft::num_complex::Complex;
use realfft::{ComplexToReal, RealFftPlanner, RealToComplex};
use std::{f64::consts::TAU, sync::Arc};

/// The length of the frames analysed, in samples; they lie a quarter frame apart.
const SIZE: usize = 2048;
const HOP: usize = SIZE / 4;
/// The sum of the squared Hann windows that overlap at each sample, a quarter frame apart.
const OVERLAP: f64 = 1.5;

/// What the alert says when Apply is pressed before a noise profile exists.
const NO_PROFILE: &str = "Select a few seconds of just noise and choose Get Noise Profile first, \
    so Noise Reduction knows what to filter out.";

/// The first step its dialog offers: what it says, its button and the command that runs.
const PROFILE_STEP: (&str, &str, &str) = (
    "Step 1: Select a few seconds of just noise, then choose Get Noise Profile.",
    "Get Noise Profile",
    "effect.get-noise-profile",
);

/// Noise Reduction, in Effect > Noise Removal and Repair; its dialog applies it.
pub const NOISE_REDUCTION: Effect = Effect {
    fields: &[
        Field::number("noiseReduction", "Noise reduction (dB)", (0.0, 48.0)).at(6.0),
        Field::number("sensitivity", "Sensitivity", (0.01, 24.0)).at(6.0),
        Field::number(
            "frequencySmoothing",
            "Frequency smoothing (bands)",
            (0.0, 12.0),
        )
        .at(6.0)
        .whole(),
        Field::radio(
            "residue",
            "Noise",
            &[("Reduce", "false"), ("Residue", "true")],
        ),
    ],
    steps: &[PROFILE_STEP],
    unready: |project| {
        let profile = &project.effects.noise_profile;
        profile.is_none().then(|| NO_PROFILE.to_string())
    },
    ..Effect::immediate(
        "Noise Reduction",
        "effect.noise-reduction",
        "Noise Removal and Repair",
        Process::Learned(reduce),
    )
};

/// Learns the noise from the selected audio of the selected tracks, as Get Noise Profile does:
/// the average power of each band, which lasts for the session.
pub fn get_noise_profile(project: &mut Project, _: &Json) -> Result<Json, String> {
    NOISE_REDUCTION.needs_audio(project)?;
    project.select_all_if_required();
    let span = (project.selection.start, project.selection.end);
    let selected = project.tracks.iter().filter(|track| track.selected);
    let channels: Vec<Vec<f32>> = selected
        .flat_map(|track| selected_audio(track, span))
        .collect();
    project.effects.noise_profile = Some(Spectra::new().profile(&channels));
    Ok(Json::Null)
}

/// Reduces the noise the noise profile describes in each channel, or leaves only what that
/// removes with Residue chosen.
fn reduce(channels: &mut [Vec<f32>], settings: &Json, _: f64, learned: &Effects) {
    let Some(noise) = &learned.noise_profile else {
        return;
    };
    let (spectra, rule) = (Spectra::new(), Rule::new(noise, settings));
    for samples in channels {
        *samples = spectra.reduced(samples, &rule);
    }
}

/// How each band of a frame changes: kept while louder than the noise by the sensitivity, else
/// lowered by the noise reduction, then raised to the average of the bands around it.
struct Rule {
    /// The power above which each band is kept.
    threshold: Vec<f64>,
    /// The gain of a band of noise.
    floor: f64,
    /// How many bands on each side a band's gain is averaged with.
    smoothing: usize,
    /// True to keep only what reducing removes.
    residue: bool,
}

impl Rule {
    /// The rule for the noise profile `noise` with these settings.
    fn new(noise: &[f64], settings: &Json) -> Rule {
        let above = 10_f64.powf(number(settings, "sensitivity") / 10.0);
        Rule {
            threshold: noise.iter().map(|power| power * above).collect(),
            floor: 10_f64.powf(-number(settings, "noiseReduction") / 20.0),
            smoothing: number(settings, "frequencySmoothing") as usize,
            residue: checked(settings, "residue"),
        }
    }

    /// The gain of each band of `spectrum`.
    fn gains(&self, spectrum: &[Complex<f64>]) -> Vec<f64> {
        let bands = spectrum.iter().zip(&self.threshold);
        let raw: Vec<f64> = bands
            .map(|(band, limit)| {
                if band.norm_sqr() > *limit {
                    1.0
                } else {
                    self.floor
                }
            })
            .collect();
        let smoothed = |band: usize| {
            let near =
                band.saturating_sub(self.smoothing)..raw.len().min(band + self.smoothing + 1);
            let average = raw[near.clone()].iter().sum::<f64>() / near.len() as f64;
            raw[band].max(average)
        };
        (0..raw.len()).map(smoothed).collect()
    }

    /// Changes each band of `spectrum` by its gain, or by what the gain removes for the residue.
    fn apply(&self, spectrum: &mut [Complex<f64>]) {
        let gains = self.gains(spectrum);
        for (band, gain) in spectrum.iter_mut().zip(gains) {
            *band *= if self.residue { 1.0 - gain } else { gain };
        }
    }
}

/// The transforms between Hann-windowed frames of samples and their spectra.
struct Spectra {
    forward: Arc<dyn RealToComplex<f64>>,
    inverse: Arc<dyn ComplexToReal<f64>>,
    window: Vec<f64>,
}

impl Spectra {
    fn new() -> Spectra {
        let mut planner = RealFftPlanner::new();
        let hann = |index: usize| 0.5 - 0.5 * (TAU * index as f64 / SIZE as f64).cos();
        Spectra {
            forward: planner.plan_fft_forward(SIZE),
            inverse: planner.plan_fft_inverse(SIZE),
            window: (0..SIZE).map(hann).collect(),
        }
    }

    /// The spectrum of the windowed frame of `samples` starting at `at`, which may lie before
    /// them; silent outside them.
    fn spectrum(&self, samples: &[f32], at: isize) -> Vec<Complex<f64>> {
        let sample = |index: usize| {
            let place = usize::try_from(at + index as isize).ok();
            place.and_then(|place| samples.get(place)).copied()
        };
        let window = self.window.iter().enumerate();
        let mut frame: Vec<f64> = window
            .map(|(index, weight)| weight * f64::from(sample(index).unwrap_or_default()))
            .collect();
        let mut spectrum = self.forward.make_output_vec();
        let _ = self.forward.process(&mut frame, &mut spectrum);
        spectrum
    }

    /// The average power of each band over every whole frame of `channels`, or over the first
    /// frame of a channel shorter than one.
    fn profile(&self, channels: &[Vec<f32>]) -> Vec<f64> {
        let mut total = vec![0.0; SIZE / 2 + 1];
        let mut count = 0;
        for samples in channels {
            let whole = samples.len().saturating_sub(SIZE);
            for at in (0..=whole).step_by(HOP) {
                let spectrum = self.spectrum(samples, at as isize);
                let bands = total.iter_mut().zip(&spectrum);
                bands.for_each(|(sum, band)| *sum += band.norm_sqr());
                count += 1;
            }
        }
        total
            .iter()
            .map(|sum| sum / f64::from(count.max(1)))
            .collect()
    }

    /// `samples` with each frame's bands changed by `rule`, the frames windowed again and added
    /// back together.
    fn reduced(&self, samples: &[f32], rule: &Rule) -> Vec<f32> {
        let mut out = vec![0.0; samples.len() + 2 * SIZE];
        let first = HOP as isize - SIZE as isize;
        for at in (first..samples.len() as isize).step_by(HOP) {
            let mut spectrum = self.spectrum(samples, at);
            rule.apply(&mut spectrum);
            let mut frame = self.inverse.make_output_vec();
            let _ = self.inverse.process(&mut spectrum, &mut frame);
            let place = (at + SIZE as isize) as usize;
            let back = frame.iter().zip(&self.window);
            let scale = SIZE as f64 * OVERLAP;
            for (out, (sample, weight)) in out[place..].iter_mut().zip(back) {
                *out += sample * weight / scale;
            }
        }
        let kept = out[SIZE..SIZE + samples.len()].iter();
        kept.map(|sample| *sample as f32).collect()
    }
}
