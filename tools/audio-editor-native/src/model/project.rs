//! The open project: its audio tracks of clips and label tracks, the selection and the view of
//! the timeline.

use crate::model::band::Band;
pub use crate::model::clip::Clip;
use crate::model::cut_line::CutLine;
use crate::model::note::Note;
use crate::model::sample_format::{FLOAT32, SampleFormat};
use crate::model::spectrogram::{TrackView, default_settings};
use crate::model::tags::Tags;
use crate::model::{edit::Clipboard, effect::Effects, history::History, label::Label};
use crate::model::{grid::Grid, mixing::Mix, mixing::Realtime, preferences::Preferences};
use crate::model::{recording::Take, timer::Timer, transport::Transport};
pub use crate::model::{scale::Scale, view::View};
use crate::shared::json::Json;

/// The height of a collapsed track, in pixels.
pub const COLLAPSED_HEIGHT: f64 = 56.0;

/// An audio track, or a label track while it holds labels.
#[derive(Clone, Debug, PartialEq)]
pub struct Track {
    pub name: String,
    /// The sample rate in Hz.
    pub rate: u32,
    /// 1 for mono, 2 for stereo.
    pub channels: usize,
    /// How the track stores its samples.
    pub format: SampleFormat,
    /// Its Wave Color, from 0 for Instrument 1 to 3 for Instrument 4.
    pub color: usize,
    /// The clips in time order. Clips on one track never overlap.
    pub clips: Vec<Clip>,
    /// A label track's labels in time order, in place of clips; None for an audio track.
    pub labels: Option<Vec<Label>>,
    /// Time track speed points (time, percent) in time order; None otherwise.
    pub speed: Option<Vec<(f64, f64)>>,
    /// A note track's notes in time order, in place of clips; None otherwise.
    pub notes: Option<Vec<Note>>,
    pub selected: bool,
    pub scale: Scale,
    /// The track's height in the track area while expanded, in pixels.
    pub height: f64,
    /// True while the track is collapsed to a thin row.
    pub collapsed: bool,
    /// Its Gain and Pan sliders and Mute and Solo buttons.
    pub mix: Mix,
    pub realtime: Realtime,
    /// How the track is drawn: Waveform, Spectrogram or Multi-view.
    pub view: TrackView,
    /// Its Spectrogram Settings, as changed_settings in model/spectrogram.rs keeps them.
    pub spectrogram: Json,
    /// The audio Cut removed while Enable cut lines was checked, in time order.
    pub cut_lines: Vec<CutLine>,
}

impl Track {
    /// An empty track of `channels` channels at `rate`.
    pub fn empty(name: &str, rate: u32, channels: usize) -> Track {
        Track {
            name: name.to_string(),
            rate,
            channels,
            format: FLOAT32,
            color: 0,
            clips: Vec::new(),
            labels: None,
            speed: None,
            notes: None,
            selected: false,
            scale: Scale::default(),
            height: 150.0,
            collapsed: false,
            mix: Mix::default(),
            realtime: Realtime::default(),
            view: TrackView::Waveform,
            spectrogram: default_settings(),
            cut_lines: Vec::new(),
        }
    }

    /// A track holding one clip of the same name, starting at 0 s.
    pub fn new(name: &str, rate: u32, channels: Vec<Vec<f32>>) -> Track {
        let mut track = Track::empty(name, rate, channels.len());
        track.clips.push(Clip::new(name.to_string(), 0.0, channels));
        track
    }

    /// The track's height in the track area: a thin row while it is collapsed.
    pub fn shown_height(&self) -> f64 {
        if self.collapsed {
            COLLAPSED_HEIGHT
        } else {
            self.height
        }
    }

    pub fn rate(&self) -> f64 {
        f64::from(self.rate)
    }

    /// Where the track's last clip ends; 0 without clips.
    pub fn end(&self) -> f64 {
        let ends = self.clips.iter().map(|clip| clip.end(self.rate()));
        ends.fold(0.0, f64::max)
    }
}

/// The selected time on the selected tracks; the cursor when start and end are equal.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Selection {
    pub start: f64,
    pub end: f64,
    /// The index of the track whose name was clicked last, where a range of tracks starts.
    pub anchor: Option<usize>,
    /// The start and end Store Selection kept for Retrieve Selection.
    pub stored: Option<(f64, f64)>,
    /// Where Store Cursor Position kept the cursor for Cursor to Stored Cursor Position.
    pub stored_cursor: Option<f64>,
    /// The selected frequencies.
    pub band: Band,
    /// The frequencies Toggle Spectral Selection last cleared, which it selects again.
    pub cleared_band: Band,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Project {
    /// The name of the project file it was saved as or opened from; empty before then.
    pub name: String,
    /// Where that project file is, which Save Project saves to again.
    pub path: Option<String>,
    /// The project rate in Hz.
    pub rate: u32,
    /// True while there are changes since the project was last saved.
    pub modified: bool,
    /// The tracks in project order, top to bottom.
    pub tracks: Vec<Track>,
    pub selection: Selection,
    /// The index of the track with the keyboard focus, if one has it.
    pub focus: Option<usize>,
    /// What the Selection toolbar's fields show, as view.selection-mode names it: start-end,
    /// start-length, length-end or length-center.
    pub selection_mode: &'static str,
    /// What the Spectral Selection toolbar's fields show, as view.spectral-selection-mode names
    /// it: low-high or center-width.
    pub spectral_selection_mode: &'static str,
    pub view: View,
    pub grid: Grid,
    pub clipboard: Option<Clipboard>,
    /// Each change since the project started, which undo and redo move through.
    pub history: History,
    pub transport: Transport,
    /// The recording under way, while there is one.
    pub recording: Option<Take>,
    /// What the effects keep: the last one applied, which Repeat Last Effect applies again, and
    /// the noise profile.
    pub effects: Effects,
    /// What the alert shows now, such as a file that cannot be read, or None.
    pub problem: Option<String>,
    pub move_selection_with_tracks: bool,
    pub sync_lock: bool,
    /// Whether Recover projects offers unsaved work.
    pub recovering: bool,
    pub timer: Option<Timer>,
    pub tags: Tags,
    /// The settings of Preferences, which every project of a session shares.
    pub preferences: Preferences,
    /// The files the last run of a macro on files made, each by its name, which save with
    /// format macro-files gives in one ZIP.
    pub macro_files: Vec<(String, Vec<u8>)>,
}

impl Default for Project {
    /// An empty project at the default sample rate of Preferences.
    fn default() -> Self {
        let preferences = Preferences::default();
        Project {
            name: String::new(),
            path: None,
            rate: preferences.number("defaultSampleRate") as u32,
            modified: false,
            tracks: Vec::new(),
            selection: Selection::default(),
            focus: None,
            selection_mode: "start-end",
            spectral_selection_mode: "low-high",
            view: View::default(),
            grid: Grid::default(),
            clipboard: None,
            history: History::default(),
            transport: Transport::default(),
            recording: None,
            effects: Effects::default(),
            problem: None,
            move_selection_with_tracks: false,
            sync_lock: false,
            recovering: false,
            timer: None,
            tags: Tags::default(),
            preferences,
            macro_files: Vec::new(),
        }
    }
}

impl Project {
    /// Where the project's last clip ends.
    pub fn end(&self) -> f64 {
        self.tracks.iter().map(Track::end).fold(0.0, f64::max)
    }

    /// The index of the track with the keyboard focus, while that track exists.
    pub fn focused(&self) -> Option<usize> {
        self.focus.filter(|index| *index < self.tracks.len())
    }

    /// Index of the track `args` names, else the focused, first selected or first track.
    pub fn chosen_track(&self, args: &Json) -> Result<usize, String> {
        let selected = self.tracks.iter().position(|track| track.selected);
        let index = match args.get("track") {
            None | Some(Json::Null) => Some(self.focused().or(selected).unwrap_or(0)),
            Some(track) => track.as_index(),
        };
        let index = index.filter(|index| *index < self.tracks.len());
        index.ok_or_else(|| "There is no such track.".to_string())
    }

    /// The number of tracks and of collapsed ones, which Auto-fit track height follows.
    pub fn track_layout(&self) -> (usize, usize) {
        let collapsed = self.tracks.iter().filter(|track| track.collapsed).count();
        (self.tracks.len(), collapsed)
    }

    /// Shares the track area's height among the expanded tracks, the collapsed ones keeping their
    /// thin row, while Auto-fit track height is on in Preferences.
    pub fn auto_fit(&mut self) {
        if !self.preferences.checked("autoFitTrackHeight") {
            return;
        }
        let (count, collapsed) = self.track_layout();
        let free = self.view.height - collapsed as f64 * COLLAPSED_HEIGHT;
        let height = free / (count - collapsed).max(1) as f64;
        let expanded = self.tracks.iter_mut().filter(|track| !track.collapsed);
        expanded.for_each(|track| track.height = height.max(COLLAPSED_HEIGHT));
    }

    /// The vertical scale `track` is drawn against: its own, or its top half while it is collapsed
    /// and Half-wave display when collapsed is on in Preferences.
    pub fn drawn_scale(&self, track: &Track) -> Scale {
        let half = self.preferences.checked("halfWaveDisplayWhenCollapsed");
        match half && track.collapsed {
            true => track.scale.half_wave(),
            false => track.scale,
        }
    }

    /// Adds a track below the others. The first track sets the project rate, and a project
    /// without audio until now is fitted to the width of the track area.
    pub fn add_track(&mut self, track: Track) {
        if self.tracks.is_empty() {
            self.rate = track.rate;
        }
        let had_audio = self.end() > 0.0;
        self.tracks.push(track);
        if !had_audio && self.end() > 0.0 {
            (self.view.start, self.view.end) = (0.0, self.end());
        }
        self.modified = true;
    }
}
