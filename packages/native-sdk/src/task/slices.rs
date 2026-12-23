//! A task in slices between frames, for a page with one thread.

use super::{State, Step};
use web_time::{Duration, Instant};

/// How long a frame works on a task, at least and at most. Between the two it works for as long as
/// the rest of the frame took, so a page that draws slowly still gets work done.
const SLICE: (Duration, Duration) = (Duration::from_millis(8), Duration::from_millis(30));

pub(super) struct Runner<T> {
    step: Box<dyn FnMut() -> Step<T> + Send>,
    /// When the last slice ended.
    ended: Option<Instant>,
}

impl<T> Runner<T> {
    pub(super) fn start(step: Box<dyn FnMut() -> Step<T> + Send>) -> Runner<T> {
        Runner { step, ended: None }
    }

    pub(super) fn state(&mut self) -> State<T> {
        let started = Instant::now();
        let away = self.ended.map_or(SLICE.0, |ended| started - ended);
        let slice = away.clamp(SLICE.0, SLICE.1);
        loop {
            match (self.step)() {
                Step::Done(result) => return State::Done(result),
                Step::Working(share) if started.elapsed() >= slice => {
                    self.ended = Some(Instant::now());
                    return State::Working(share);
                }
                Step::Working(_) => {}
            }
        }
    }
}
