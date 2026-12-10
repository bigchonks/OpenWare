//! What the Recording page of Preferences changes about recording: the track it goes onto and
//! that track's name, what it sends to the playback device, when it pauses, and the labels that
//! mark the input the device dropped.

use crate::model::label::Label;
use crate::model::preferences::{ACTIVATION_LEVEL, CUSTOM_NAME, CUSTOM_TRACK_NAME, NAME_PARTS};
use crate::model::preferences::{HEAR_OTHER_TRACKS, INPUT_MONITORING, RECORD_ON_NEW_TRACK};
use crate::model::preferences::{Preferences, SOUND_ACTIVATED};
use crate::model::project::{Project, Track};
use crate::model::transport::Sends;
use crate::shared::date_time::{date_time, now};

/// The name of the label track that marks the input the device dropped, and of its labels.
const DROPOUTS: (&str, &str) = ("Dropouts", "Dropout");

impl Project {
    /// The track a recording of `channels` channels goes onto: the first selected audio track of
    /// as many channels, or else a new track, as always while Record on a new track is on.
    pub fn recording_track(&mut self, channels: usize) -> usize {
        let found = self.selected_track_of(channels);
        let new_track = self.preferences.checked(RECORD_ON_NEW_TRACK);
        match found.filter(|_| !new_track) {
            Some(track) => track,
            None => self.add_recording_track(channels),
        }
    }

    /// The first selected audio track of `channels` channels, which a recording of as many
    /// channels can go onto.
    pub fn selected_track_of(&self, channels: usize) -> Option<usize> {
        let fits = |track: &Track| track.audio_selected() && track.channels == channels;
        self.tracks.iter().position(fits)
    }

    /// Adds an empty track of `channels` channels for a recording, named as the Recording page
    /// says, and selects it alone; its index.
    pub fn add_recording_track(&mut self, channels: usize) -> usize {
        match self.recorded_track_name() {
            Some(name) => self.add_named_track(&name, channels),
            None => self.add_new_track(channels),
        }
    }

    /// The name of a new recorded track while Custom Track Name or a part that follows the name
    /// is checked: the With text, or else the Default audio track name, then the parts, joined by
    /// underscores. None when the default name is numbered as Tracks > Add New numbers it.
    fn recorded_track_name(&self) -> Option<String> {
        let preferences = &self.preferences;
        let custom = preferences.checked(CUSTOM_TRACK_NAME);
        let parts = self.name_parts();
        if !custom && parts.is_empty() {
            return None;
        }
        let base = base_name(preferences, custom).to_string();
        let named = [base].into_iter().chain(parts);
        let named: Vec<String> = named.filter(|part| !part.is_empty()).collect();
        Some(named.join("_")).filter(|name| !name.is_empty())
    }

    /// The parts checked to follow a recorded track's name: the new track's number among the
    /// audio tracks, the date and the time, such as 1, 2026-11-20 and 10-45-00.
    fn name_parts(&self) -> Vec<String> {
        let number = self
            .tracks
            .iter()
            .filter(|track| track.holds_audio())
            .count()
            + 1;
        let stamp = date_time(now());
        let (date, time) = stamp.split_once(' ').unwrap_or_default();
        let parts = [number.to_string(), date.to_string(), time.replace(':', "-")];
        let checked = NAME_PARTS.map(|key| self.preferences.checked(key));
        let kept = parts.into_iter().zip(checked);
        kept.filter_map(|(part, on)| on.then_some(part)).collect()
    }

    /// The tracks a recording onto the track at `track` sends to the playback device: the others
    /// while Hear other tracks while recording is on, and that one while Audible input monitoring
    /// is on.
    pub(super) fn recording_sends(&self, track: usize) -> Sends {
        let others = self.preferences.checked(HEAR_OTHER_TRACKS);
        let input = self.preferences.checked(INPUT_MONITORING);
        match (others, input) {
            (true, true) => Sends::Every,
            (true, false) => Sends::AllBut(track),
            (false, true) => Sends::Only(track),
            (false, false) => Sends::Nothing,
        }
    }

    /// While sound activated recording is on, the Sound activation level as a fraction of full
    /// scale.
    pub(super) fn activation_level(&self) -> Option<f32> {
        let decibels = self.preferences.number(ACTIVATION_LEVEL.arg);
        let on = self.preferences.checked(SOUND_ACTIVATED);
        on.then(|| 10f64.powf(decibels / 20.0) as f32)
    }

    /// Adds a label track named Dropouts with a label named Dropout over each of `dropouts`, the
    /// spans of input the device dropped, unless there are none.
    pub(super) fn mark_dropouts(&mut self, dropouts: &[(f64, f64)]) {
        if dropouts.is_empty() {
            return;
        }
        let (track_name, label_name) = DROPOUTS;
        let mut track = Track::label_track(track_name, self.rate);
        let label = |span: &(f64, f64)| Label::new(label_name, *span);
        track.labels = Some(dropouts.iter().map(label).collect());
        self.add_track(track);
    }
}

/// The name a recorded track's parts follow: the With text while Custom Track Name is `custom`,
/// and the Default audio track name otherwise.
fn base_name(preferences: &Preferences, custom: bool) -> &str {
    match custom {
        true => preferences.text(CUSTOM_NAME),
        false => preferences.text("defaultAudioTrackName"),
    }
}
