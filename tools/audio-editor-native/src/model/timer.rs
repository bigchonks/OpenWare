//! Timer recording state.

use crate::model::{history::History, project::Project, recording::Input};
use crate::shared::json::Json;

#[derive(Clone, Debug, PartialEq)]
pub struct Timer {
    pub recording: bool,
    /// Seconds to the start, then to the end.
    pub left: f64,
    pub duration: f64,
    /// Input (None: the device) and channels.
    pub input: (Option<Input>, usize),
    /// Automatic save/export options.
    pub files: Vec<Json>,
    /// Recorded project they save.
    pub made: Option<Box<Project>>,
}

impl Timer {
    /// "waiting" or "recording"; None once ended.
    pub fn phase(&self) -> Option<&'static str> {
        match (&self.made, self.recording) {
            (Some(_), _) => None,
            (None, true) => Some("recording"),
            (None, false) => Some("waiting"),
        }
    }
}

impl Project {
    /// Counts down `seconds`, then records; the transport's seconds.
    pub(super) fn count_down(&mut self, seconds: f64) -> f64 {
        let Some(timer) = self.timer.as_mut().filter(|timer| timer.made.is_none()) else {
            return seconds;
        };
        if timer.recording || seconds < timer.left {
            let moved = seconds.min(timer.left);
            timer.left -= moved;
            return if timer.recording { moved } else { 0.0 };
        }
        let rest = seconds - timer.left;
        (timer.recording, timer.left) = (true, timer.duration);
        let (input, channels) = timer.input.clone();
        let track = self.recording_track(channels);
        self.record(track, self.selection.start, input);
        self.count_down(rest)
    }

    /// Stops recording when time is up.
    pub(super) fn end_timer(&mut self) {
        let timer = self.timer.as_ref();
        if timer.is_some_and(|timer| timer.phase() == Some("recording") && timer.left <= 0.0) {
            self.stop();
        }
    }

    /// Keeps a stopped recording's project.
    pub(super) fn keep_timed(&mut self) {
        if self.timer.as_ref().and_then(Timer::phase) != Some("recording") {
            return;
        }
        let made = Project {
            timer: None,
            history: History::default(),
            ..self.clone()
        };
        if let Some(timer) = self.timer.as_mut() {
            timer.made = Some(Box::new(made));
        }
    }
}
