//! Phaser, Tremolo and Wahwah (audio.modulation).

use crate::model::effect::{Effect, Field, Process, number};
use crate::shared::{dynamics::gain, filter::Pass, filter::Section, json::Json};
use std::f64::consts::TAU;

pub(super) const GROUP: &str = "Distortion and Modulation";
const PHASER_STEP: usize = 20;
/// Phaser LFO bend, lingering low.
const PHASER_SHAPE: f64 = 4.0;
const WAHWAH_STEP: usize = 30;

const WAVEFORMS: [(&str, &str); 5] = [
    ("Sine", "sine"),
    ("Triangle", "triangle"),
    ("Sawtooth", "sawtooth"),
    ("Inverse Sawtooth", "inverse-sawtooth"),
    ("Square", "square"),
];

const LFO_FREQUENCY: &str = "lfoFrequency";
const LFO_START_PHASE: Field =
    Field::number("lfoStartPhase", "LFO Start Phase (deg.)", (0.0, 360.0));
const OUTPUT_GAIN: Field = Field::number("outputGain", "Output gain (dB)", (-30.0, 30.0)).at(-6.0);

const fn whole(arg: &'static str, label: &'static str, range: (f64, f64), at: f64) -> Field {
    Field::number(arg, label, range).at(at).whole()
}

pub const PHASER: Effect = Effect {
    fields: &[
        whole("stages", "Stages", (2.0, 24.0), 2.0),
        whole("dryWet", "Dry/Wet", (0.0, 255.0), 128.0),
        Field::number(LFO_FREQUENCY, "LFO Frequency (Hz)", (0.001, 4.0)).at(0.4),
        LFO_START_PHASE,
        whole("depth", "Depth", (0.0, 255.0), 100.0),
        whole("feedback", "Feedback (%)", (-100.0, 100.0), 0.0),
        OUTPUT_GAIN,
    ],
    ..Effect::immediate("Phaser", "effect.phaser", GROUP, Process::Channel(phaser))
};

pub const TREMOLO: Effect = Effect {
    fields: &[
        Field::choice("waveformType", "Waveform type", &WAVEFORMS),
        Field::number("startingPhase", "Starting phase (degrees)", (-180.0, 180.0)).whole(),
        whole("wetLevel", "Wet level (percent)", (1.0, 100.0), 40.0),
        Field::number("frequency", "Frequency (Hz)", (0.001, f32::MAX as f64)).at(4.0),
    ],
    ..Effect::immediate(
        "Tremolo",
        "effect.tremolo",
        GROUP,
        Process::Channel(tremolo),
    )
};

pub const WAHWAH: Effect = Effect {
    fields: &[
        Field::number(LFO_FREQUENCY, "LFO Frequency (Hz)", (0.1, 4.0)).at(1.5),
        LFO_START_PHASE,
        whole("depth", "Depth (%)", (0.0, 100.0), 70.0),
        Field::number("resonance", "Resonance", (0.1, 10.0)).at(2.5),
        whole(
            "wahFrequencyOffset",
            "Wah Frequency Offset (%)",
            (0.0, 100.0),
            30.0,
        ),
        OUTPUT_GAIN,
    ],
    ..Effect::immediate("Wahwah", "effect.wahwah", GROUP, Process::Channel(wahwah))
};

/// 0 to 1 per frame; phase 0 starts at 1.
fn lfo(settings: &Json, rate: f64) -> impl Fn(usize) -> f64 {
    let step = TAU * number(settings, LFO_FREQUENCY) / rate;
    let phase = number(settings, LFO_START_PHASE.arg).to_radians();
    move |frame| (1.0 + (frame as f64 * step + phase).cos()) / 2.0
}

/// All-pass Stages swept by the LFO.
fn phaser(samples: &mut [f32], settings: &Json, rate: f64) {
    let lfo = lfo(settings, rate);
    let wet = number(settings, "dryWet") / 255.0;
    let depth = number(settings, "depth") / 255.0;
    let feedback = number(settings, "feedback") / 101.0;
    let out = gain(number(settings, OUTPUT_GAIN.arg));
    let mut states = vec![0.0; number(settings, "stages") as usize];
    let (mut pole, mut fed) = (0.0, 0.0);
    for (frame, sample) in samples.iter_mut().enumerate() {
        if frame % PHASER_STEP == 0 {
            let shaped = (lfo(frame + 1) * PHASER_SHAPE).exp_m1() / PHASER_SHAPE.exp_m1();
            pole = 1.0 - shaped * depth;
        }
        let dry = f64::from(*sample);
        fed = states
            .iter_mut()
            .fold(dry + fed * feedback, |input, state| {
                let before = *state;
                *state = pole * before + input;
                before - pole * *state
            });
        *sample = ((fed * wet + dry * (1.0 - wet)) * out) as f32;
    }
}

/// Full at LFO top, down by Wet level at bottom.
fn tremolo(samples: &mut [f32], settings: &Json, rate: f64) {
    let shape = settings.get("waveformType").and_then(Json::as_str);
    let wave = waveform(shape.unwrap_or_default());
    let wet = number(settings, "wetLevel") / 100.0;
    let cycles = number(settings, "frequency") / rate;
    let start = number(settings, "startingPhase") / 360.0;
    for (frame, sample) in samples.iter_mut().enumerate() {
        let level = 1.0 - wet / 2.0 * (1.0 - wave((start + frame as f64 * cycles).rem_euclid(1.0)));
        *sample = (f64::from(*sample) * level) as f32;
    }
}

/// -1 to 1 by cycle share, rising from 0 like a sine.
fn waveform(name: &str) -> fn(f64) -> f64 {
    let saw = |share: f64| 2.0 * (share + 0.5).fract() - 1.0;
    match name {
        "triangle" => |share| (TAU * share).sin().asin() / TAU * 4.0,
        "sawtooth" => saw,
        "inverse-sawtooth" => |share| 1.0 - 2.0 * (share + 0.5).fract(),
        "square" => |share| if share < 0.5 { 1.0 } else { -1.0 },
        _ => |share| (TAU * share).sin(),
    }
}

/// Low-pass (Q: Resonance) swept from Offset by Depth.
fn wahwah(samples: &mut [f32], settings: &Json, rate: f64) {
    let lfo = lfo(settings, rate);
    let depth = number(settings, "depth") / 100.0;
    let offset = number(settings, "wahFrequencyOffset") / 100.0;
    let resonance = number(settings, "resonance");
    let out = gain(number(settings, OUTPUT_GAIN.arg));
    let mut section = Section::normalized([1.0, 0.0, 0.0], [1.0, 0.0, 0.0]);
    let mut state = [0.0; 2];
    for (frame, sample) in samples.iter_mut().enumerate() {
        if frame % WAHWAH_STEP == 0 {
            let sweep = lfo(frame + 1) * depth * (1.0 - offset) + offset;
            let cutoff = ((sweep - 1.0) * 6.0).exp() * rate / 2.0;
            section = Section::second_order(Pass::Low, cutoff, resonance, rate);
        }
        *sample = (section.next(f64::from(*sample), &mut state) * out) as f32;
    }
}
