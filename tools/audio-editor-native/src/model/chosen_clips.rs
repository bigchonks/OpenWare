//! Which clips a clip command acts on: the one its arguments name, or those the selection touches.

use crate::model::project::{Clip, Project, Track};
use crate::shared::json::Json;

impl Track {
    /// The indices of the clips that the time from `start` to `end` touches.
    pub fn touched(&self, (start, end): (f64, f64)) -> Vec<usize> {
        let rate = self.rate();
        let touches = |clip: &Clip| clip.start <= end && start <= clip.end(rate);
        let clips = self.clips.iter().enumerate();
        clips
            .filter(|(_, clip)| touches(clip))
            .map(|(at, _)| at)
            .collect()
    }
}

impl Project {
    /// The clip `args` names by its track and its index on the track, as its Clip menu does; None
    /// when `args` names no track.
    pub fn named_clip(&self, args: &Json) -> Result<Option<(usize, usize)>, String> {
        let index = |key| args.get(key).and_then(Json::as_index);
        let Some(track) = index("track") else {
            return Ok(None);
        };
        let clip = index("clip").unwrap_or(0);
        let found = self
            .tracks
            .get(track)
            .and_then(|track| track.clips.get(clip));
        let missing = || format!("Track {track} has no clip {clip}.");
        found.map(|_| Some((track, clip))).ok_or_else(missing)
    }

    /// The clips the selected time touches on the selected tracks, by track and index.
    pub fn selected_clips(&self) -> Vec<(usize, usize)> {
        let time = (self.selection.start, self.selection.end);
        let tracks = self.tracks.iter().enumerate();
        let selected = tracks.filter(|(_, track)| track.selected);
        let clips = |(index, track): (usize, &Track)| {
            let touched = track.touched(time).into_iter();
            touched.map(move |at| (index, at))
        };
        selected.flat_map(clips).collect()
    }

    /// The clip at `at`, by track and index.
    pub fn clip(&self, (track, at): (usize, usize)) -> &Clip {
        &self.tracks[track].clips[at]
    }

    /// Whether a selected clip plays at a pitch or a speed of its own, which Render Pitch and
    /// Speed writes into its audio.
    pub fn selected_stretched(&self) -> bool {
        let clips = self.selected_clips();
        clips.into_iter().any(|at| self.clip(at).stretch.changed())
    }
}
