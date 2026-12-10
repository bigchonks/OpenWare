//! Punch and Roll Record: the track it records onto, the pre-roll it plays before recording, and
//! the crossfade that joins what it records to the audio it replaces.

use crate::model::preferences::{CROSSFADE, PRE_ROLL};
use crate::model::process::selected_audio;
use crate::model::project::{Clip, Project, Track};
use crate::model::recording::Input;

impl Project {
    /// The selected audio track Punch and Roll Record records onto: the first with `channels`
    /// channels, as many as Recording Channels; a problem when no selected track has them.
    pub fn punch_track(&self, channels: usize) -> Result<usize, String> {
        self.selected_track_of(channels).ok_or_else(|| {
            let kind = if channels == 1 { "mono" } else { "stereo" };
            format!("Select a {kind} audio track to punch in on.")
        })
    }

    /// Punches in on the track at `track`: plays from the Pre-roll of Preferences before `start`,
    /// or from the project's start when that is nearer, then records from `start` as record
    /// does, taking in `input`. When it stops, the recording replaces all the track holds after
    /// `start`, with the Crossfade of Preferences at the join.
    pub fn punch_in(&mut self, track: usize, start: f64, input: Option<Input>) {
        self.record(track, start, input);
        let crossfade = self.preferences.number(CROSSFADE.arg) / 1000.0;
        if let Some(take) = self.recording.as_mut() {
            take.crossfade = Some(crossfade);
        }
        let from = (start - self.preferences.number(PRE_ROLL.arg)).max(0.0);
        let transport = &mut self.transport;
        (transport.position, transport.sent) = (from, (from, from));
    }

    /// While a recording punches in, the index of the track it records onto and the time it
    /// starts recording at: that track plays up to that time, as the pre-roll.
    pub fn pre_roll(&self) -> Option<(usize, f64)> {
        let take = self.recording.as_ref()?;
        take.crossfade.map(|_| (take.track, take.start))
    }
}

impl Track {
    /// Puts `clip`, what a recording took in, on the track in place of the audio it covers. A
    /// recording that punched in with a crossfade `crossfade` seconds long replaces all the track
    /// holds after its start instead, fading from that audio into its own across the crossfade.
    pub fn take_in(&mut self, mut clip: Clip, crossfade: Option<f64>) {
        let mut end = clip.end(self.rate());
        if let Some(seconds) = crossfade {
            self.fade_into(&mut clip, seconds);
            end = end.max(self.end());
        }
        self.lift(clip.start, end);
        self.clips.push(clip);
        self.clips.sort_by(|a, b| a.start.total_cmp(&b.start));
    }

    /// Fades `clip` in over its first `seconds` from the audio the track holds there.
    fn fade_into(&self, clip: &mut Clip, seconds: f64) {
        let rate = self.rate();
        let frames = ((seconds * rate).round() as usize).min(clip.frames());
        let span = (clip.start, clip.start + frames as f64 / rate);
        let before = selected_audio(self, span);
        for (samples, before) in clip.channels.iter_mut().zip(&before) {
            crossfade(samples, before);
        }
    }
}

/// Fades `samples` in from `before` across as many samples as `before` holds.
fn crossfade(samples: &mut [f32], before: &[f32]) {
    let length = before.len() as f32;
    for (at, (sample, old)) in samples.iter_mut().zip(before).enumerate() {
        let share = at as f32 / length;
        *sample = old * (1.0 - share) + *sample * share;
    }
}
