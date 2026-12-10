//! Delay (audio.delay) and Freeverb Reverb (audio.reverb).

use crate::model::effect::{Effect, Field, Process, checked, number};
use crate::model::process::Audio;
use crate::shared::filter::{Pass, Section, filter};
use crate::shared::{dynamics::gain, json::Json, resample::resample, time_stretch::shift_pitch};

const TYPES: [(&str, &str); 3] = [
    ("Regular", "regular"),
    ("Bouncing Ball", "bouncing-ball"),
    ("Reverse Bouncing Ball", "reverse-bouncing-ball"),
];

const MENU: &str = "Delay and Reverb";

const PITCH_EFFECTS: [(&str, &str); 3] = [
    ("Pitch/Tempo", "pitch-tempo"),
    ("Low-quality Pitch Shift", "low-quality-pitch-shift"),
    ("High-quality Pitch Shift", "high-quality-pitch-shift"),
];

pub const DELAY: Effect = Effect {
    fields: &[
        Field::choice("delayType", "Delay type", &TYPES),
        Field::number(
            "delayLevelPerEcho",
            "Delay level per echo (dB)",
            (-30.0, 1.0),
        )
        .at(-6.0),
        Field::number("delayTime", "Delay time (seconds)", (0.0, 5.0)).at(0.3),
        Field::choice("pitchChangeEffect", "Pitch change effect", &PITCH_EFFECTS),
        Field::number(
            "pitchChangePerEcho",
            "Pitch change per echo (semitones)",
            (-2.0, 2.0),
        ),
        Field::number("numberOfEchoes", "Number of echoes", (1.0, 30.0))
            .at(5.0)
            .whole(),
        Field::choice(
            "allowDurationToChange",
            "Allow duration to change",
            &[("Yes", "true"), ("No", "false")],
        ),
    ],
    ..Effect::immediate("Delay", "effect.delay", MENU, Process::Reshape(delay))
};

fn choice<'a>(settings: &'a Json, arg: &str) -> &'a str {
    settings.get(arg).and_then(Json::as_str).unwrap_or_default()
}

/// Echo times (s): Delay time gaps, shrinking (Ball) or growing (Reverse).
pub(super) fn echo_times(settings: &Json) -> Vec<f64> {
    let delay = number(settings, "delayTime");
    let count = number(settings, "numberOfEchoes").round().max(1.0) as usize;
    let gap = |echo: usize| match choice(settings, "delayType") {
        "bouncing-ball" => count - echo + 1,
        "reverse-bouncing-ball" => echo,
        _ => count,
    };
    let next = |time: &mut f64, echo: usize| {
        *time += delay * gap(echo) as f64 / count as f64;
        Some(*time)
    };
    (1..=count).scan(0.0, next).collect()
}

/// Shifted `echo` x the pitch change; only Pitch/Tempo changes the length.
fn shifted(audio: &Audio, echo: usize, settings: &Json) -> Audio {
    let semitones = number(settings, "pitchChangePerEcho") * echo as f64;
    let factor = 2_f64.powf(semitones / 12.0);
    match choice(settings, "pitchChangeEffect") {
        _ if semitones == 0.0 => audio.clone(),
        "pitch-tempo" => resample(audio, 1.0 / factor),
        effect => shift_pitch(audio, factor, effect == "high-quality-pitch-shift"),
    }
}

/// Mixes in `echo` x `gain` from frame `at`, truncated.
fn add(out: &mut Audio, (at, gain, echo): (usize, f32, Audio)) {
    for (samples, added) in out.iter_mut().zip(echo) {
        let room = samples.get_mut(at..).unwrap_or_default();
        room.iter_mut().zip(added).for_each(|(s, a)| *s += a * gain);
    }
}

/// `audio` plus fading echoes; lengthened to fit them if allowed.
fn delay(audio: Audio, settings: &Json, rate: f64) -> Audio {
    let level = number(settings, "delayLevelPerEcho");
    let echo = |(index, time): (usize, f64)| {
        let gain = gain(level * (index + 1) as f64) as f32;
        let at = (time * rate).round() as usize;
        (at, gain, shifted(&audio, index + 1, settings))
    };
    let times = echo_times(settings);
    let echoes: Vec<_> = times.into_iter().enumerate().map(echo).collect();
    let frames = audio.first().map_or(0, Vec::len);
    let end = |(at, _, echo): &(usize, f32, Audio)| at + echo.first().map_or(0, Vec::len);
    let longest = echoes.iter().map(end).fold(frames, usize::max);
    let length = if checked(settings, "allowDurationToChange") {
        longest
    } else {
        frames
    };
    let mut out = audio;
    out.iter_mut().for_each(|s| s.resize(length, 0.0));
    echoes.into_iter().for_each(|echo| add(&mut out, echo));
    out
}

/// Freeverb comb/all-pass lengths at 44.1 kHz.
const COMBS: [usize; 8] = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
const ALL_PASSES: [usize; 4] = [556, 441, 341, 225];
/// Right channel's extra filter samples at full width.
const SPREAD: f64 = 23.0;

const fn percent(arg: &'static str, label: &'static str, default: f64) -> Field {
    Field::number(arg, label, (0.0, 100.0)).at(default)
}

pub const REVERB: Effect = Effect {
    fields: &[
        percent("roomSize", "Room Size (%)", 75.0),
        Field::number("preDelay", "Pre-delay (ms)", (0.0, 200.0)).at(10.0),
        percent("reverberance", "Reverberance (%)", 50.0),
        percent("damping", "Damping (%)", 50.0),
        percent("toneLow", "Tone Low (%)", 100.0),
        percent("toneHigh", "Tone High (%)", 100.0),
        Field::number("wetGain", "Wet Gain (dB)", (-20.0, 10.0)).at(-1.0),
        Field::number("dryGain", "Dry Gain (dB)", (-20.0, 10.0)).at(-1.0),
        percent("stereoWidth", "Stereo Width (%)", 100.0),
        Field::switch("wetOnly", "Wet Only"),
    ],
    factory: reverb_presets,
    ..Effect::immediate("Reverb", "effect.reverb", MENU, Process::Channels(reverb))
};

fn back(line: &[f32], index: usize, length: usize) -> f32 {
    index.checked_sub(length).map_or(0.0, |at| line[at])
}

/// Damped feedback comb filter.
fn comb(input: &[f32], length: usize, feedback: f32, damping: f32) -> Vec<f32> {
    let (mut line, mut out) = (vec![0.0; input.len()], vec![0.0; input.len()]);
    let mut low = 0.0;
    for (index, sample) in input.iter().enumerate() {
        out[index] = back(&line, index, length);
        low = out[index] * (1.0 - damping) + low * damping;
        line[index] = sample + low * feedback;
    }
    out
}

fn all_pass(input: &[f32], length: usize) -> Vec<f32> {
    let mut line = vec![0.0; input.len()];
    let each = input.iter().enumerate();
    each.map(|(index, sample)| {
        let delayed = back(&line, index, length);
        line[index] = sample + delayed / 2.0;
        delayed - sample
    })
    .collect()
}

/// Channel `index` wet: pre-delay, tone, parallel combs, serial all-passes.
fn reverberation(samples: &[f32], settings: &Json, rate: f64, index: usize) -> Vec<f32> {
    let share = |arg: &str| number(settings, arg) / 100.0;
    let scale = rate / 44_100.0 * (0.1 + 0.9 * share("roomSize"));
    let spread = index as f64 * SPREAD * share("stereoWidth");
    let length = |base: usize| ((base as f64 + spread) * scale).round() as usize;
    let by = ((number(settings, "preDelay") * rate / 1000.0).round() as usize).min(samples.len());
    let mut input = vec![0.0; by];
    input.extend_from_slice(&samples[..samples.len() - by]);
    let shelf = |pass, hz, tone| Section::shelf(pass, hz, 30.0 * share(tone) - 30.0, rate);
    let shelves = [
        shelf(Pass::Low, 250.0, "toneLow"),
        shelf(Pass::High, 4000.0, "toneHigh"),
    ];
    filter(&shelves, &mut input);
    let feedback = (1.0 - 0.7 * (0.02_f64 / 0.7).powf(share("reverberance"))) as f32;
    let damping = (0.2 + 0.3 * share("damping")) as f32;
    let mut summed = vec![0.0; input.len()];
    for base in COMBS {
        let echoes = comb(&input, length(base), feedback, damping);
        summed.iter_mut().zip(echoes).for_each(|(s, e)| *s += e);
    }
    let wet = ALL_PASSES
        .iter()
        .fold(summed, |out, base| all_pass(&out, length(*base)));
    let gain = (0.015 * gain(number(settings, "wetGain"))) as f32;
    wet.into_iter().map(|sample| sample * gain).collect()
}

/// Mixes wet into dry at Dry Gain (0 with Wet Only).
fn reverb(channels: &mut [Vec<f32>], settings: &Json, rate: f64) {
    let dry = if checked(settings, "wetOnly") {
        0.0
    } else {
        gain(number(settings, "dryGain")) as f32
    };
    for (index, samples) in channels.iter_mut().enumerate() {
        let wet = reverberation(samples, settings, rate, index);
        samples
            .iter_mut()
            .zip(wet)
            .for_each(|(sample, wet)| *sample = *sample * dry + wet);
    }
}

/// Factory presets; VALUES follow REVERB's fields but Wet Only.
const NAMES: [&str; 9] = [
    "Vocal I",
    "Vocal II",
    "Bathroom",
    "Small Room Bright",
    "Small Room Dark",
    "Medium Room",
    "Large Room",
    "Church Hall",
    "Cathedral",
];
const VALUES: [[i16; 9]; 9] = [
    [70, 20, 40, 99, 100, 50, -12, 0, 70],
    [50, 0, 50, 99, 50, 100, -1, -1, 70],
    [16, 8, 80, 0, 0, 100, -6, 0, 100],
    [30, 10, 50, 50, 50, 100, -1, -1, 100],
    [30, 10, 50, 50, 100, 0, -1, -1, 100],
    [75, 10, 40, 50, 100, 70, -1, -1, 70],
    [85, 10, 40, 50, 100, 80, 0, -6, 90],
    [90, 32, 60, 50, 100, 50, 0, -12, 100],
    [90, 16, 90, 50, 100, 0, 0, -20, 100],
];

fn reverb_presets() -> Vec<(&'static str, Json)> {
    let preset = |(name, values): (&'static str, [i16; 9])| {
        let args = REVERB.fields.iter().map(|field| field.arg);
        (
            name,
            Json::object(args.zip(values.map(|value| Json::Number(value.into())))),
        )
    };
    NAMES.into_iter().zip(VALUES).map(preset).collect()
}
