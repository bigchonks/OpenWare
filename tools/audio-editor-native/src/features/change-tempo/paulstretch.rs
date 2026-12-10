//! Paulstretch (audio.paulstretch).

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::{process::Audio, project::Project};
use crate::shared::{json::Json, random::Random};
use realfft::{ComplexToReal, RealFftPlanner, RealToComplex, num_complex::Complex};
use std::f64::consts::{PI, TAU};
use std::sync::Arc;

const LARGEST: f64 = f32::MAX as f64;
const SMALLEST_HALF: usize = 128;
const BLEND: usize = 100;
/// (1 + 1/√2) / 2, so blocks join with no dip.
const SHAPE: f64 = 0.853_553_390_593;
const BLOCK_GAIN: f64 = 2.0;
const STRETCH_FACTOR: &str = "stretchFactor";

pub const PAULSTRETCH: Effect = Effect {
    fields: &[
        Field::number(STRETCH_FACTOR, "Stretch Factor", (1.0, LARGEST))
            .at(10.0)
            .plain(),
        Field::number(
            "timeResolution",
            "Time Resolution (seconds)",
            (0.01, LARGEST),
        )
        .at(0.25)
        .plain(),
    ],
    refuses,
    ..Effect::immediate(
        "Paulstretch",
        "effect.paulstretch",
        "Pitch and Tempo",
        Process::Reshape(paulstretch),
    )
};

/// Power of 2 nearest Time Resolution / 2, at least SMALLEST_HALF.
fn half_window(settings: &Json, rate: f64) -> usize {
    let half = rate * number(settings, "timeResolution") / 2.0;
    let power = 2f64.powf(half.log2().round().min(40.0));
    (power as usize).max(SMALLEST_HALF)
}

fn refuses(project: &Project, settings: &Json) -> Option<String> {
    let rate = f64::from(project.rate);
    let seconds = project.selection.end - project.selection.start;
    if seconds * number(settings, STRETCH_FACTOR) > 86_400.0 {
        return Some("The stretched audio would last more than a day.".into());
    }
    let window = 2.0 * half_window(settings, rate) as f64 / rate;
    (seconds <= window).then(|| {
        let at_least = format!("increasing the audio selection to at least {window:.2} seconds");
        let shorter = format!("reducing the 'Time Resolution' to less than {seconds:.2} seconds");
        format!("Audio selection too short to process.\n\nTry {at_least}, or {shorter}.")
    })
}

/// Stretches each channel; factor offsets half windows lost at ends.
fn paulstretch(audio: Audio, settings: &Json, rate: f64) -> Audio {
    let half = half_window(settings, rate);
    let frames = audio.first().map_or(0, Vec::len) as f64;
    if frames <= 2.0 * half as f64 {
        return audio;
    }
    let edges = frames / (frames - 2.0 * half as f64);
    let factor = 1.0 + (number(settings, STRETCH_FACTOR) - 1.0) * edges;
    let mut stretcher = Stretcher::new(half, factor);
    audio.iter().map(|x| stretcher.stretched(x)).collect()
}

struct Stretcher {
    half: usize,
    /// Output / input length.
    factor: f64,
    forward: Arc<dyn RealToComplex<f32>>,
    inverse: Arc<dyn ComplexToReal<f32>>,
    window: Vec<f32>,
    random: Random,
}

impl Stretcher {
    fn new(half: usize, factor: f64) -> Stretcher {
        let size = 2 * half;
        let mut planner = RealFftPlanner::new();
        let hann = |i: usize| (0.5 - 0.5 * (TAU * i as f64 / size as f64).cos()) as f32;
        Stretcher {
            half,
            factor,
            forward: planner.plan_fft_forward(size),
            inverse: planner.plan_fft_inverse(size),
            window: (0..size).map(hann).collect(),
            random: Random::seeded(),
        }
    }

    /// Half block per window, hopping half/factor; ends blend.
    fn stretched(&mut self, samples: &[f32]) -> Vec<f32> {
        let mut window = vec![0.0; 2 * self.half];
        let mut before = window.clone();
        let (mut stretched, mut read, mut owed) = (Vec::new(), 0, 0.0);
        let mut step = window.len();
        while read < samples.len() {
            window.drain(..step);
            window.extend((read..read + step).map(|at| samples.get(at).unwrap_or(&0.0)));
            let mut block = self.block(&window, &mut before);
            if read == 0 {
                block = self.block(&window, &mut before);
                blend(&mut block, samples, false);
            }
            read += step;
            if read >= samples.len() {
                blend(&mut block, samples, true);
            }
            stretched.extend(block);
            let due = self.half as f64 / self.factor + owed;
            (step, owed) = ((due.floor() as usize).min(window.len()), due.fract());
        }
        stretched
    }

    /// `window` with random phases, faded over and replacing `before`.
    fn block(&mut self, window: &[f32], before: &mut Vec<f32>) -> Vec<f32> {
        let size = window.len();
        let shaped = window.iter().zip(&self.window);
        let mut frame: Vec<f32> = shaped.map(|(x, w)| x * w).collect();
        let mut spectrum = self.forward.make_output_vec();
        let _ = self.forward.process(&mut frame, &mut spectrum);
        for band in &mut spectrum {
            *band = Complex::from_polar(band.norm(), (PI * self.random.signed()) as f32);
        }
        let last = spectrum.len() - 1;
        (spectrum[0], spectrum[last]) = (Complex::default(), Complex::default());
        let mut heard = self.inverse.make_output_vec();
        let _ = self.inverse.process(&mut spectrum, &mut heard);
        let step = PI / self.half as f64;
        let sample = |i: usize| {
            let fade = 0.5 + 0.5 * (i as f64 * step).cos();
            let new = f64::from(heard[i + self.half]) / size as f64;
            let joined = new * (1.0 - fade) + f64::from(before[i]) / size as f64 * fade;
            let shape = SHAPE - (1.0 - SHAPE) * (2.0 * i as f64 * step).cos();
            (joined * shape * BLOCK_GAIN) as f32
        };
        let block = (0..self.half).map(sample).collect();
        *before = heard;
        block
    }
}

/// Blends `block`'s first/last BLEND samples into `samples`.
fn blend(block: &mut [f32], samples: &[f32], at_end: bool) {
    let length = BLEND.min(block.len() - 1).min(samples.len());
    for i in 0..length {
        let share = i as f32 / length as f32;
        let (out, own) = if at_end {
            (block.len() - 1 - i, samples.len() - 1 - i)
        } else {
            (i, i)
        };
        block[out] = block[out] * share + samples[own] * (1.0 - share);
    }
}
