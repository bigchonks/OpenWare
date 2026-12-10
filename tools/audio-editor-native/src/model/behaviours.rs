//! How editing treats selections, clips, labels and solo, as the Tracks Behaviors page of
//! Preferences sets it (audio.edit-behaviours); the features that edit ask here.

use crate::model::label::{LABEL_TRACK_NAME, Label, place};
use crate::model::preferences::{
    CUT_LINES, FOCUS_CYCLES, MOVE_OTHER_CLIPS, SELECT_ALL_IF_REQUIRED,
};
use crate::model::preferences::{PASTE_NEW_CLIPS, SOLO_BUTTON, TYPE_TO_LABEL};
use crate::model::project::{Project, Track};

impl Project {
    /// Selects every track and all of the project's time.
    pub fn select_all(&mut self) {
        let tracks = self.tracks.iter_mut();
        tracks.for_each(|track| track.selected = true);
        (self.selection.start, self.selection.end) = (0.0, self.end());
    }

    /// Whether some time and an audio track are selected, as an effect needs.
    pub fn audio_selected(&self) -> bool {
        let selected = self.tracks.iter().any(Track::audio_selected);
        selected && self.selection.end > self.selection.start
    }

    /// Whether an action that needs audio selected selects all of it first while none is, as
    /// Select all audio if selection required asks for once the project holds an audio track.
    pub fn selects_all_when_required(&self) -> bool {
        let audio = self.tracks.iter().any(Track::holds_audio);
        audio && self.preferences.checked(SELECT_ALL_IF_REQUIRED)
    }

    /// Selects all audio while none is selected and Select all audio if selection required is
    /// checked, as an action that needs audio selected does first.
    pub fn select_all_if_required(&mut self) {
        if !self.audio_selected() && self.selects_all_when_required() {
            self.select_all();
        }
    }

    /// Whether Cut leaves a cut line holding the audio it removes, as Enable cut lines asks for.
    pub fn leaves_cut_lines(&self) -> bool {
        self.preferences.checked(CUT_LINES)
    }

    /// Whether removing audio moves the clips after it left, as Editing a clip can move other
    /// clips asks for.
    pub fn moves_other_clips(&self) -> bool {
        self.preferences.checked(MOVE_OTHER_CLIPS)
    }

    /// Whether pasted audio always becomes clips of its own, as Always paste audio as new clips
    /// asks for, rather than joining the clip it lands in.
    pub fn pastes_new_clips(&self) -> bool {
        self.preferences.checked(PASTE_NEW_CLIPS)
    }

    /// Whether moving the focus past the last track reaches the first, and back, as Move track
    /// focus cycles asks for.
    pub fn focus_cycles(&self) -> bool {
        self.preferences.checked(FOCUS_CYCLES)
    }

    /// Whether soloing a track unsolos the others, as the Simple Solo button does.
    pub fn solos_one(&self) -> bool {
        self.preferences.text(SOLO_BUTTON) == "simple"
    }

    /// Whether typing adds a label at the selection, as Type to create a label asks for while an
    /// audio track is selected.
    pub fn types_labels(&self) -> bool {
        let audio = self.tracks.iter().any(Track::audio_selected);
        audio && self.preferences.checked(TYPE_TO_LABEL)
    }

    /// The index of the label track a new label goes on: the first selected label track, else
    /// the first label track; None without one.
    fn labels_for_new(&self) -> Option<usize> {
        let tracks = &self.tracks;
        let selected = tracks
            .iter()
            .position(|track| track.selected && track.labels.is_some());
        selected.or_else(|| tracks.iter().position(|track| track.labels.is_some()))
    }

    /// Where a new label starting at `start` goes: the index of its label track, past the last
    /// track when it needs a new one, and its index on that track.
    pub fn new_label_place(&self, start: f64) -> [usize; 2] {
        let Some(track) = self.labels_for_new() else {
            return [self.tracks.len(), 0];
        };
        let labels = self.tracks[track].labels.as_deref().unwrap_or_default();
        [track, labels.partition_point(|label| label.start <= start)]
    }

    /// Adds a label holding `text` over `span` to the label track new labels go on, or to a new
    /// one named Labels 1 below the others, and selects that track, as one step of the history.
    pub fn add_label(&mut self, text: &str, span: (f64, f64)) {
        let [track, _] = self.new_label_place(span.0);
        if track == self.tracks.len() {
            let name = self.numbered_name(LABEL_TRACK_NAME);
            self.add_track(Track::label_track(&name, self.rate));
        }
        let track = &mut self.tracks[track];
        track.selected = true;
        let labels = track.labels.get_or_insert_default();
        place(labels, Label::new(text, span));
        self.push_step("Add Label", format!("Added label '{text}'"));
    }
}

impl Track {
    /// Whether the track holds audio, not labels or a time track's speed.
    pub fn holds_audio(&self) -> bool {
        self.labels.is_none() && self.speed.is_none() && self.notes.is_none()
    }
}
