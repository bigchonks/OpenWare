//! Fade In and Fade Out, which fade the selected audio in or out in a straight line (audio.fades),
//! Studio Fade Out, a curved fade to silence that closes on high frequencies first
//! (audio.studio-fade-out), and Adjustable Fade, a fade of a chosen shape between two levels
//! (audio.adjustable-fade).

mod crossfades;
#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Part, Process, number};
use crate::model::field::Choices;
use crate::model::session::Command;
use crate::shared::json::Json;
use std::f64::consts::{PI, TAU};

/// Fade In, in Effect > Fading; its menu item applies it at once, with no dialog.
pub const FADE_IN: Effect = Effect::immediate(
    "Fade In",
    "effect.fade-in",
    "Fading",
    Process::Samples(fade_in),
);

/// Fade Out, in Effect > Fading; its menu item applies it at once, with no dialog.
pub const FADE_OUT: Effect = Effect::immediate(
    "Fade Out",
    "effect.fade-out",
    "Fading",
    Process::Samples(fade_out),
);

/// Studio Fade Out, in Effect > Fading; its menu item applies it at once, with no dialog.
pub const STUDIO_FADE_OUT: Effect = Effect::immediate(
    "Studio Fade Out",
    "effect.studio-fade-out",
    "Fading",
    Process::Channel(studio_fade_out),
);

/// Adjustable Fade, in Effect > Fading; its dialog applies it.
pub const ADJUSTABLE_FADE: Effect = Effect {
    fields: &[
        Field::choice("fadeType", "Fade Type", FADE_TYPES),
        Field::number("midFadeAdjust", "Mid-fade Adjust (%)", (-100.0, 100.0)),
        Field::choice("startEndAs", "Start/End as", UNITS),
        Field::number("start", "Start (or end)", LEVELS).plain(),
        Field::number("end", "End (or start)", LEVELS)
            .plain()
            .at(100.0),
        HANDY_PRESETS,
    ],
    ..Effect::immediate(
        "Adjustable Fade",
        "effect.adjustable-fade",
        "Fading",
        Process::Samples(adjustable_fade),
    )
};

pub const COMMANDS: [Command; 6] = [
    Command::applies(&FADE_IN),
    Command::applies(&FADE_OUT),
    Command::applies(&STUDIO_FADE_OUT),
    Command::applies(&ADJUSTABLE_FADE),
    Command::applies(&crossfades::CROSSFADE_CLIPS),
    Command::applies(&crossfades::CROSSFADE_TRACKS),
];

const FADE_TYPES: Choices = &[
    ("Fade Up", "fade-up"),
    ("Fade Down", "fade-down"),
    ("S-Curve Up", "s-curve-up"),
    ("S-Curve Down", "s-curve-down"),
];

const UNITS: Choices = &[("% of Original", "percent-of-original"), ("dB Gain", DB)];

/// The value Start/End as takes for dB Gain.
const DB: &str = "db-gain";

/// The range of Start (or end) and End (or start), in percent or dB.
const LEVELS: (f64, f64) = (-1000.0, 1000.0);

/// Handy Presets, whose choice other than None Selected overrides the other settings.
const HANDY_PRESETS: Field = Field::choice(
    "handyPresets",
    "Handy Presets (override controls)",
    &[
        ("None Selected", "none"),
        ("Linear In", "linear-in"),
        ("Linear Out", "linear-out"),
        ("Exponential In", "exponential-in"),
        ("Exponential Out", "exponential-out"),
        ("Logarithmic In", "logarithmic-in"),
        ("Logarithmic Out", "logarithmic-out"),
        ("Rounded In", "rounded-in"),
        ("Rounded Out", "rounded-out"),
        ("Cosine In", "cosine-in"),
        ("Cosine Out", "cosine-out"),
        ("S-Curve In", "s-curve-in"),
        ("S-Curve Out", "s-curve-out"),
    ],
);

/// An Adjustable Fade's shape: its Fade Type's value, its Mid-fade Adjust, whether Start and End
/// are dB Gain rather than percent of the original, and its Start and End.
type Shape<'a> = (&'a str, f64, bool, f64, f64);

/// The shape each Handy Preset after None Selected sets, in their order.
const PRESETS: [Shape<'static>; 12] = [
    ("fade-up", 0.0, false, 0.0, 100.0),
    ("fade-down", 0.0, false, 0.0, 100.0),
    ("fade-up", 0.0, true, -60.0, 0.0),
    ("fade-down", 0.0, true, -60.0, 0.0),
    ("fade-up", 100.0, false, 0.0, 100.0),
    ("fade-down", 100.0, false, 0.0, 100.0),
    ("fade-up", 50.0, false, 0.0, 100.0),
    ("fade-down", 50.0, false, 0.0, 100.0),
    ("fade-up", 30.0, false, 0.0, 100.0),
    ("fade-down", 30.0, false, 0.0, 100.0),
    ("s-curve-up", 0.0, false, 0.0, 100.0),
    ("s-curve-down", 0.0, false, 0.0, 100.0),
];

/// The highest cutoff of Studio Fade Out's closing filter, in Hz, where it lets everything through.
const OPEN: f64 = 20_000.0;

/// Rises from silence at the selection's first frame towards full level at its end.
fn fade_in(samples: &mut [f32], _: &Json, part: Part) {
    fade(samples, part, |place, frames| (place / frames).min(1.0));
}

/// Falls from full level at the selection's start to silence at its last frame.
fn fade_out(samples: &mut [f32], _: &Json, part: Part) {
    fade(samples, part, |place, frames| {
        (1.0 - (place + 1.0) / frames).max(0.0)
    });
}

/// Scales each sample by the level `level` gives for its frame's place in the selection, out of
/// the selection's frames.
fn fade(samples: &mut [f32], part: Part, level: impl Fn(f64, f64) -> f64) {
    let frames = part.frames as f64;
    for (place, sample) in (part.before..).zip(samples) {
        *sample *= level(place as f64, frames) as f32;
    }
}

/// Fades the selection from its first frame to its last along the shape the settings give.
fn adjustable_fade(samples: &mut [f32], settings: &Json, part: Part) {
    let shape = shape(settings);
    fade(samples, part, |place, frames| {
        gain(shape, place / (frames - 1.0).max(1.0))
    });
}

/// The shape the settings give: the Handy Preset's when one is chosen, else the other settings'.
fn shape(settings: &Json) -> Shape<'_> {
    let preset = settings.get(HANDY_PRESETS.arg);
    let text = |arg| settings.get(arg).and_then(Json::as_str);
    match preset.and_then(|value| HANDY_PRESETS.option_index(value)) {
        Some(chosen) if chosen > 0 => PRESETS[chosen - 1],
        _ => (
            text("fadeType").unwrap_or("fade-up"),
            number(settings, "midFadeAdjust"),
            text("startEndAs") == Some(DB),
            number(settings, "start"),
            number(settings, "end"),
        ),
    }
}

/// The gain `shape` gives at `place` of the way through the selection, from 0 to 1: a line, or
/// a half cosine for an S-curve, bent by Mid-fade Adjust, from Start to End.
fn gain((kind, adjust, db, start, end): Shape, place: f64) -> f64 {
    let place = if kind.ends_with("down") {
        1.0 - place
    } else {
        place
    };
    let curve = if kind.starts_with("s-curve") {
        (1.0 - (PI * place).cos()) / 2.0
    } else {
        place
    };
    let level = start + (end - start) * curve.powf(2.0_f64.powf(-adjust / 50.0));
    if db {
        10.0_f64.powf(level / 20.0)
    } else {
        level / 100.0
    }
}

/// Fades `samples` at `rate` out to silence at the last one along a falling square curve,
/// through a one-pole low-pass filter whose cutoff closes with the level from OPEN, so high
/// frequencies fade first.
fn studio_fade_out(samples: &mut [f32], _: &Json, rate: f64) {
    let last = samples.len().saturating_sub(1).max(1) as f64;
    let mut low = samples.first().map_or(0.0, |&sample| f64::from(sample));
    for (place, sample) in samples.iter_mut().enumerate() {
        let left = (1.0 - place as f64 / last).powi(2);
        low += (1.0 - (-TAU * OPEN * left / rate).exp()) * (f64::from(*sample) - low);
        *sample = (low * left) as f32;
    }
}
