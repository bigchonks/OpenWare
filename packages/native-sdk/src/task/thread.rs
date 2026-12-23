//! A task on a thread of its own.

use super::{State, Step};
use std::sync::mpsc::{Receiver, TryRecvError, sync_channel};
use std::thread;

/// How many steps may wait to be read before the work waits for a frame: only the last is shown.
const UNREAD: usize = 1024;

pub(super) struct Runner<T> {
    steps: Receiver<Step<T>>,
    last: f32,
}

impl<T: Send + 'static> Runner<T> {
    pub(super) fn start(mut step: Box<dyn FnMut() -> Step<T> + Send>) -> Runner<T> {
        let (sender, steps) = sync_channel(UNREAD);
        // A dropped task closes the channel, so the next send fails and the work stops.
        thread::spawn(move || {
            loop {
                let made = step();
                let done = matches!(made, Step::Done(_));
                if sender.send(made).is_err() || done {
                    return;
                }
            }
        });
        Runner { steps, last: 0.0 }
    }
}

impl<T> Runner<T> {
    pub(super) fn state(&mut self) -> State<T> {
        loop {
            match self.steps.try_recv() {
                Ok(Step::Working(share)) => self.last = share,
                Ok(Step::Done(result)) => return State::Done(result),
                Err(TryRecvError::Empty) => return State::Working(self.last),
                Err(TryRecvError::Disconnected) => return State::Lost,
            }
        }
    }
}
