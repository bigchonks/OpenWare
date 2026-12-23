//! Long work that does not hold up the interface. The desktop runs it on a thread. A browser page
//! has one thread, so there it runs in slices between frames, which is why work comes in steps.
//!
//! ```
//! use openware_native::task::{self, Step};
//!
//! let (mut next, mut sum) = (0_u64, 0_u64);
//! let mut task = task::start(move || {
//!     if next == 1000 {
//!         return Step::Done(sum);
//!     }
//!     sum += next;
//!     next += 1;
//!     Step::Working(next as f32 / 1000.0)
//! });
//! // On each frame:
//! if let Some(sum) = task.poll() { /* show it */ }
//! ```

#[cfg(not(target_arch = "wasm32"))]
use self::thread::Runner;
#[cfg(target_arch = "wasm32")]
use slices::Runner;

#[cfg(any(target_arch = "wasm32", test))]
mod slices;
#[cfg(not(target_arch = "wasm32"))]
mod thread;

/// What one step of a task came to. Keep a step to a few milliseconds: a browser page shows no
/// frame while one runs.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Step<T> {
    /// More steps follow; the share done so far, from 0 to 1.
    Working(f32),
    Done(T),
}

/// Where a task is, as a frame finds it.
#[derive(Clone, Copy, Debug, PartialEq)]
enum State<T> {
    Working(f32),
    Done(T),
    /// The work panicked, so no result comes. In a browser the whole page stops with it.
    #[cfg_attr(target_arch = "wasm32", expect(dead_code))]
    Lost,
}

/// Work under way. Dropping it stops the work before its next step.
pub struct Task<T> {
    runner: Option<Runner<T>>,
    progress: f32,
    lost: bool,
}

/// Starts work that `step` does a part of each time it is called, until it gives `Step::Done`.
pub fn start<T: Send + 'static>(step: impl FnMut() -> Step<T> + Send + 'static) -> Task<T> {
    Task {
        runner: Some(Runner::start(Box::new(step))),
        progress: 0.0,
        lost: false,
    }
}

impl<T> Task<T> {
    /// The result, once, on the first call after the work is done. Call it on every frame while the
    /// task runs: in a browser this is also what moves the work on.
    pub fn poll(&mut self) -> Option<T> {
        match self.runner.as_mut()?.state() {
            State::Working(share) => {
                self.progress = share.clamp(0.0, 1.0);
                None
            }
            State::Done(result) => {
                (self.runner, self.progress) = (None, 1.0);
                Some(result)
            }
            State::Lost => {
                (self.runner, self.lost) = (None, true);
                None
            }
        }
    }

    /// The share done at the last poll, from 0 to 1.
    pub fn progress(&self) -> f32 {
        self.progress
    }

    /// Whether the work still runs. The interface asks for another frame while it does.
    pub fn running(&self) -> bool {
        self.runner.is_some()
    }

    /// Whether the work ended without a result because it failed.
    pub fn failed(&self) -> bool {
        self.lost
    }
}

#[cfg(test)]
mod tests;
