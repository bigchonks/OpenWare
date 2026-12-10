//! Generators, such as Tone: the effects of the Generate menu, whose sound replaces the selected
//! time of the selected tracks, goes in at the cursor, or goes on a new track named after the
//! generator at 0 s when no track is selected; with what a generator's feature uses to make one.

use crate::model::effect::Process;
pub use crate::model::effect::{Effect, Field, number, set};
use crate::model::field::LONGEST_TIME;
use crate::model::process;
use crate::model::project::{Project, Track};
pub use crate::model::session::Command;
pub use crate::shared::json::Json;

/// How a generator makes its sound with its settings: the given number of frames at the given
/// rate.
pub type Sound = fn(&Json, usize, f64) -> Vec<f32>;

/// A generator's Duration while only a cursor or nothing is selected, in seconds.
const CURSOR_DURATION: f64 = 30.0;

/// Duration, which every generator's dialog shows: how long the sound is, in seconds.
pub const DURATION: Field = Field::time("duration", "Duration");

/// Amplitude (0-1), the peak level of the sound of a generator such as Tone, 0.8 by default.
pub const AMPLITUDE: Field = Field::number("amplitude", "Amplitude (0-1)", (0.0, 1.0))
    .at(0.8)
    .plain();

impl Effect {
    /// A generator of the Generate menu named `name`, which `command` runs: its dialog shows
    /// `fields`, Duration among them, and `sound` makes its sound with their values.
    pub const fn generator(
        name: &'static str,
        command: &'static str,
        fields: &'static [Field],
        sound: Sound,
    ) -> Effect {
        Effect {
            fields,
            opening,
            refuses,
            ..Effect::immediate(name, command, "Generate", Process::Sound(sound))
        }
    }

    /// True for a generator, whose sound needs no audio selected.
    pub fn generates(&self) -> bool {
        matches!(self.process, Process::Sound(_))
    }
}

/// Opens Duration at the selection's length, or 30 s with only a cursor or nothing selected.
fn opening(project: &Project, settings: &mut Json) {
    let (start, end) = (project.selection.start, project.selection.end);
    let length = if end > start {
        end - start
    } else {
        CURSOR_DURATION
    };
    set(settings, DURATION.arg, Json::Number(length));
}

/// Why Generate is disabled: a Duration of 0 s makes no sound, and one above LONGEST_TIME, which
/// settings such as Rhythm Track's bars can give, is longer than a generator makes.
fn refuses(_: &Project, settings: &Json) -> Option<String> {
    let duration = number(settings, DURATION.arg);
    if duration > LONGEST_TIME {
        return Some(format!(
            "Choose a Duration of at most {LONGEST_TIME} seconds."
        ));
    }
    let silent = duration <= 0.0;
    silent.then(|| "Choose a Duration above 0 seconds.".to_string())
}

/// Readies the project for a generator's sound: with no audio track selected, it adds a new track
/// named `name` below the others, selected, with the cursor at 0 s, where the sound then goes.
pub fn make_room(project: &mut Project, name: &str) {
    if project.tracks.iter().any(Track::audio_selected) {
        return;
    }
    let mut track = Track::empty(name, project.rate, 1);
    track.selected = true;
    project.add_track(track);
    (project.selection.start, project.selection.end) = (0.0, 0.0);
}

/// Replaces `track`'s audio from `start` to `end` with what `sound` makes with `settings`, as
/// long as their Duration, at the track's rate, and gives where it ends. A clip that held the
/// replaced audio, or touches the sound, holds the sound too; elsewhere it is a new clip named
/// after the track.
pub fn place(track: &mut Track, span: (f64, f64), settings: &Json, sound: Sound) -> f64 {
    let duration = number(settings, DURATION.arg);
    let frames = (duration * track.rate()).round() as usize;
    let samples = sound(settings, frames, track.rate());
    process::replace(track, span, vec![samples])
}

/// `samples` scaled so that their peak is `level`; silence stays silent.
pub fn at_peak(samples: &[f64], level: f64) -> Vec<f32> {
    let peak = samples
        .iter()
        .fold(0.0, |peak: f64, sample| peak.max(sample.abs()));
    let gain = if peak > 0.0 { level / peak } else { 0.0 };
    samples
        .iter()
        .map(|sample| (sample * gain) as f32)
        .collect()
}
