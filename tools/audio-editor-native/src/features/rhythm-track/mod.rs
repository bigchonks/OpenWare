//! Rhythm Track, which generates a beat sound on every beat of a number of bars, the first of each
//! bar at the strong beat's pitch; its Duration follows the bars (audio.rhythm-track).

#[cfg(test)]
mod tests;

use crate::model::generator::{Command, DURATION, Effect, Field, Json, number, set};
use crate::shared::{random::Random, wave::pitch_frequency};
use std::f64::consts::{LN_10, TAU};

/// Rhythm Track, in the Generate menu; its dialog generates it.
pub const RHYTHM_TRACK: Effect = Effect {
    opening: |_, settings| follow_bars(settings),
    follow: |_, settings, arg| {
        if arg != DURATION.arg {
            follow_bars(settings);
        }
    },
    ..Effect::generator(
        "Rhythm Track",
        "generate.rhythm-track",
        &[
            Field::number("tempo", "Tempo (bpm)", (30.0, 300.0)).at(120.0),
            Field::number("beatsPerBar", "Beats per bar", (1.0, 20.0))
                .at(4.0)
                .whole(),
            Field::number("swingAmount", "Swing amount", (-1.0, 1.0)).plain(),
            Field::number("numberOfBars", "Number of bars", (1.0, 1000.0))
                .at(16.0)
                .whole()
                .plain(),
            Field::number(
                "startTimeOffset",
                "Start time offset (seconds)",
                (0.0, 3600.0),
            )
            .plain(),
            Field::choice("beatSound", "Beat sound", &SOUNDS),
            Field::number(
                "midiPitchOfStrongBeat",
                "MIDI pitch of strong beat",
                (18.0, 116.0),
            )
            .at(84.0)
            .whole()
            .plain(),
            Field::number(
                "midiPitchOfWeakBeat",
                "MIDI pitch of weak beat",
                (18.0, 116.0),
            )
            .at(80.0)
            .whole()
            .plain(),
            DURATION,
        ],
        rhythm,
    )
};

pub const COMMANDS: [Command; 1] = [Command::applies(&RHYTHM_TRACK)];

/// The beat sounds, as Beat sound offers them.
const SOUNDS: [(&str, &str); 8] = [
    ("Metronome Tick", "metronome-tick"),
    ("Ping (short)", "ping-short"),
    ("Ping (long)", "ping-long"),
    ("Cowbell", "cowbell"),
    ("Resonant Noise", "resonant-noise"),
    ("Noise Click", "noise-click"),
    ("Drip (short)", "drip-short"),
    ("Drip (long)", "drip-long"),
];

/// How each beat sound rings, in the order of SOUNDS: for how many seconds, and the share of it
/// that is noise rather than tone.
const RINGS: [(f64, f64); 8] = [
    (0.01, 0.0),
    (0.05, 0.0),
    (0.4, 0.0),
    (0.2, 0.1),
    (0.1, 0.5),
    (0.01, 1.0),
    (0.03, 0.0),
    (0.15, 0.0),
];

/// The level each beat sound starts at.
const LEVEL: f64 = 0.8;

/// How far a beat sound falls while it rings, in nepers: to a thousandth.
const RING_FALL: f64 = 3.0 * LN_10;

/// Sets Duration to the time from the start to the end of the last bar.
fn follow_bars(settings: &mut Json) {
    let bars = number(settings, "beatsPerBar") * number(settings, "numberOfBars");
    let length = number(settings, "startTimeOffset") + bars * 60.0 / number(settings, "tempo");
    set(settings, DURATION.arg, Json::Number(length));
}

/// `frames` samples at `rate` of the beats the settings describe; swing moves every second beat
/// by up to a third of a beat.
fn rhythm(settings: &Json, frames: usize, rate: f64) -> Vec<f32> {
    let mut out = vec![0.0; frames];
    let per_bar = number(settings, "beatsPerBar").max(1.0) as usize;
    let beat = 60.0 / number(settings, "tempo");
    let swing = number(settings, "swingAmount") * beat / 3.0;
    let kind = settings.get("beatSound").and_then(Json::as_str);
    let sound = SOUNDS.iter().position(|(_, name)| Some(*name) == kind);
    let sound = RINGS[sound.unwrap_or_default()];
    let mut random = Random::seeded();
    for index in 0..per_bar * number(settings, "numberOfBars") as usize {
        let swung = if index % 2 == 1 { swing } else { 0.0 };
        let time = number(settings, "startTimeOffset") + index as f64 * beat + swung;
        let start = ((time * rate).round() as usize).min(frames);
        let strong = index % per_bar == 0;
        let pitch = if strong {
            "midiPitchOfStrongBeat"
        } else {
            "midiPitchOfWeakBeat"
        };
        let frequency = pitch_frequency(number(settings, pitch));
        ring(&mut out[start..], (frequency, rate), sound, &mut random);
    }
    out
}

/// Writes a beat sound at the start of `out`: a tone at `frequency` at `rate` with its share of
/// noise, ringing for `length` seconds as it falls to a thousandth.
fn ring(
    out: &mut [f32],
    (frequency, rate): (f64, f64),
    (length, noise): (f64, f64),
    random: &mut Random,
) {
    let frames = ((length * rate).round() as usize).min(out.len());
    for (frame, sample) in out[..frames].iter_mut().enumerate() {
        let time = frame as f64 / rate;
        let tone = (TAU * frequency * time).cos();
        let sound = (1.0 - noise) * tone + noise * random.signed();
        *sample = (LEVEL * (-RING_FALL * time / length).exp() * sound) as f32;
    }
}
