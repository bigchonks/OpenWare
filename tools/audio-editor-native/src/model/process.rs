//! How an effect changes the selected audio of a track: one channel of a clip at a time, one or
//! every channel of the whole selection at once, or the whole track at once when it moves audio in
//! time or changes its length; or how a generator's sound replaces it.

use crate::model::project::{Project, Track};
use crate::model::{contrast::Contrast, edit::render, effect::Effect, generator};
use crate::shared::json::Json;
use std::slice;

/// Where the samples an effect changes at once lie in the selection: the frames of the selection
/// before them, and the selection's length in frames, at their track's rate.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Part {
    pub before: usize,
    pub frames: usize,
}

/// Effect state kept for the session.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Effects {
    /// The last effect applied, with Effect::kept settings.
    pub last: Option<(&'static Effect, Json)>,
    /// Noise band powers from Get Noise Profile, for Noise Reduction.
    pub noise_profile: Option<Vec<f64>>,
    /// Contrast Analysis's measurements.
    pub contrast: Contrast,
}

/// Audio of one or more channels, each a list of samples.
pub type Audio = Vec<Vec<f32>>;

/// How an effect changes the selected audio of a selected track with its settings.
#[derive(Clone, Copy, Debug)]
pub enum Process {
    /// Changes one channel of the selected part of a clip, which `Part` places in the selection.
    Samples(fn(&mut [f32], &Json, Part)),
    /// Changes one channel of the whole selection at once, silent where no clip is, given the
    /// track's rate, as an effect whose output hears earlier input, such as Echo, does. What it
    /// gives where no clip is stays unheard.
    Channel(fn(&mut [f32], &Json, f64)),
    /// Changes every channel of the whole selection at once, as Channel does each, for an effect
    /// whose channels share how they change, such as Compressor.
    Channels(fn(&mut [Vec<f32>], &Json, f64)),
    /// Changes every channel of the whole selection at once, as Channels does, with what the
    /// effects learned in the session, as Noise Reduction does with the noise profile.
    Learned(fn(&mut [Vec<f32>], &Json, f64, &Effects)),
    /// Changes the track's audio from the selection's start to its end at once, as an effect that
    /// moves audio in time, such as Reverse, does.
    Track(fn(&mut Track, (f64, f64), &Json)),
    /// Changes the track's audio from the selection's start to its end at once, changing its
    /// length as Repeat does, and gives where the changed audio ends.
    Resize(fn(&mut Track, (f64, f64), &Json) -> f64),
    /// Makes every channel of the whole selection, silent where no clip is, into audio of another
    /// length, given the track's rate, as Change Speed does; it replaces the selection.
    Reshape(fn(Audio, &Json, f64) -> Audio),
    /// Changes the audio of every selected track among these from the selection's start to its
    /// end at once, as an effect that hears them all does, and gives where it ends.
    Tracks(fn(&mut [Track], (f64, f64), &Json) -> f64),
    /// Makes a generator's sound with its settings: the given number of frames at the given rate,
    /// which replace the selection, or go in at the cursor.
    Sound(generator::Sound),
    /// Changes the whole project as one step, as label-adding analyzers do.
    Project(fn(&mut Project, &Json) -> Result<Json, String>),
}

impl Process {
    /// Changes the audio of the selected audio tracks among `tracks` from the selection's start to its
    /// end with `settings` and what the effects learned, and gives where the changed audio ends on
    /// the track it ends latest on.
    pub fn run_all(
        self,
        tracks: &mut [Track],
        span: (f64, f64),
        settings: &Json,
        learned: &Effects,
    ) -> f64 {
        if let Process::Tracks(process) = self {
            return process(tracks, span, settings);
        }
        let selected = tracks.iter_mut().filter(|track| track.audio_selected());
        let ends = selected.map(|track| self.run(track, span, settings, learned));
        ends.fold(span.0, f64::max)
    }

    /// Changes `track`'s audio from `start` to `end` with `settings` and what the effects learned,
    /// and gives where the changed audio ends.
    pub fn run(
        self,
        track: &mut Track,
        (start, end): (f64, f64),
        settings: &Json,
        learned: &Effects,
    ) -> f64 {
        match self {
            Process::Samples(process) => {
                let frames = ((end - start) * track.rate()).round() as usize;
                track.change_samples(start, end, |samples, before, _| {
                    process(samples, settings, Part { before, frames });
                });
                end
            }
            Process::Channel(process) => {
                by_channel(track, (start, end), |audio, rate| {
                    let each = audio.iter_mut();
                    each.for_each(|samples| process(samples, settings, rate));
                });
                end
            }
            Process::Channels(process) => {
                by_channel(track, (start, end), |audio, rate| {
                    process(audio, settings, rate)
                });
                end
            }
            Process::Learned(process) => {
                by_channel(track, (start, end), |audio, rate| {
                    process(audio, settings, rate, learned)
                });
                end
            }
            Process::Track(process) => {
                process(track, (start, end), settings);
                end
            }
            Process::Resize(process) => process(track, (start, end), settings),
            Process::Reshape(process) => {
                let audio = selected_audio(track, (start, end));
                let changed = process(audio, settings, track.rate());
                replace(track, (start, end), changed)
            }
            Process::Tracks(process) => process(slice::from_mut(track), (start, end), settings),
            Process::Sound(sound) => generator::place(track, (start, end), settings, sound),
            Process::Project(_) => end,
        }
    }
}

/// Each channel of `track`'s audio from `start` to `end`, silent where no clip is.
pub fn selected_audio(track: &Track, (start, end): (f64, f64)) -> Vec<Vec<f32>> {
    let piece = track.copy(start, end);
    render(&piece.clips, track.rate(), (start, end), track.channels)
}

/// Replaces `track`'s audio from `start` to `end` with `audio` at the track's rate, and gives
/// where it ends. A clip that held the replaced audio, or touches the new, holds it too; elsewhere
/// it is a new clip named after the track.
pub fn replace(track: &mut Track, (start, end): (f64, f64), audio: Vec<Vec<f32>>) -> f64 {
    let length = audio.first().map_or(0, Vec::len) as f64 / track.rate();
    let piece = Track::new(&track.name, track.rate, audio);
    track.clear(start, end);
    track.insert(start, &piece, (0.0, length));
    start + length
}

/// Changes the channels of `track`'s audio from `start` to `end` at once with `change`, given
/// the track's rate: silent where no clip is, and kept only where one is.
pub fn by_channel(
    track: &mut Track,
    (start, end): (f64, f64),
    change: impl Fn(&mut [Vec<f32>], f64),
) {
    let rate = track.rate();
    let mut audio = selected_audio(track, (start, end));
    change(&mut audio, rate);
    track.change_samples(start, end, |samples, before, channel| {
        let changed = audio[channel].iter().skip(before);
        samples
            .iter_mut()
            .zip(changed)
            .for_each(|(old, new)| *old = *new);
    });
}
