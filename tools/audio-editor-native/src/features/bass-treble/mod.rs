//! Bass and Treble, which raises or lowers the bass and the treble with a low and a high shelf
//! (audio.bass-treble).

#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Process, checked, number, set};
use crate::model::{project::Project, session::Command};
use crate::shared::filter::{Pass, Section, filter};
use crate::shared::json::Json;

/// Where the bass shelf ends and where the treble shelf starts, in Hz.
const BASS: f64 = 250.0;
const TREBLE: f64 = 3000.0;

/// The settings' arg names.
const LINK: &str = "linkVolumeControlToToneControls";

/// Bass and Treble, in Effect > EQ and Filters; its dialog applies it.
pub const BASS_TREBLE: Effect = Effect {
    fields: &[
        Field::number("bass", "Bass (dB)", (-30.0, 30.0)),
        Field::number("treble", "Treble (dB)", (-30.0, 30.0)),
        Field::number("volume", "Volume (dB)", (-30.0, 30.0)),
        Field::switch(LINK, "Link Volume control to Tone controls"),
    ],
    follow: level,
    ..Effect::immediate(
        "Bass and Treble",
        "effect.bass-treble",
        "EQ and Filters",
        Process::Channel(tone),
    )
};

pub const COMMANDS: [Command; 1] = [Command::applies(&BASS_TREBLE)];

/// While Volume is linked to the tone controls, sets it to keep the level: down by half of each
/// raise of Bass or Treble, and up by a quarter of each cut.
fn level(_: &Project, settings: &mut Json, _: &str) {
    if checked(settings, LINK) {
        let keeping = |arg| {
            let raise = number(settings, arg);
            if raise > 0.0 {
                raise / 2.0
            } else {
                raise / 4.0
            }
        };
        let volume = -(keeping("bass") + keeping("treble"));
        set(settings, "volume", Json::Number(volume.clamp(-30.0, 30.0)));
    }
}

/// Raises or lowers what lies below BASS by Bass (dB) and above TREBLE by Treble (dB), then
/// changes the whole by Volume (dB).
fn tone(samples: &mut [f32], settings: &Json, rate: f64) {
    let shelf = |pass, frequency: f64, arg| {
        Section::shelf(
            pass,
            frequency.min(rate * 0.49),
            number(settings, arg),
            rate,
        )
    };
    let sections = [
        shelf(Pass::Low, BASS, "bass"),
        shelf(Pass::High, TREBLE, "treble"),
    ];
    filter(&sections, samples);
    let gain = 10f64.powf(number(settings, "volume") / 20.0) as f32;
    samples.iter_mut().for_each(|sample| *sample *= gain);
}
