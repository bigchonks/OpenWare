use super::slices;
use super::{State, Step, start};
use std::sync::Arc;
use std::sync::atomic::{AtomicU32, Ordering};
use std::thread::sleep;
use std::time::{Duration, Instant};

fn wait_until(mut met: impl FnMut() -> bool) -> bool {
    let until = Instant::now() + Duration::from_secs(5);
    while Instant::now() < until {
        if met() {
            return true;
        }
        sleep(Duration::from_millis(1));
    }
    false
}

/// Adds 0 to 9 up, one number a step.
fn adding() -> impl FnMut() -> Step<u32> + Send {
    let (mut next, mut sum) = (0, 0);
    move || {
        if next == 10 {
            return Step::Done(sum);
        }
        sum += next;
        next += 1;
        Step::Working(next as f32 / 10.0)
    }
}

#[test]
fn a_task_gives_its_result_once() {
    let mut task = start(adding());
    let mut result = None;
    assert!(wait_until(|| {
        result = task.poll();
        result.is_some()
    }));
    assert_eq!(result, Some(45));
    assert_eq!((task.progress(), task.running()), (1.0, false));
    assert_eq!(task.poll(), None);
    assert!(!task.failed());
}

#[test]
fn a_dropped_task_stops() {
    let steps = Arc::new(AtomicU32::new(0));
    let counted = Arc::clone(&steps);
    let task = start(move || {
        counted.fetch_add(1, Ordering::SeqCst);
        sleep(Duration::from_millis(1));
        Step::<()>::Working(0.5)
    });
    assert!(wait_until(|| steps.load(Ordering::SeqCst) > 2));
    drop(task);
    // The step held by the thread ends, and with it the closure's hold on the counter.
    assert!(wait_until(|| Arc::strong_count(&steps) == 1));
}

#[test]
fn a_task_that_panics_is_failed_not_running() {
    let mut task = start(|| -> Step<()> { panic!("as a fault in a tool would") });
    assert!(wait_until(|| task.poll().is_none() && !task.running()));
    assert!(task.failed());
}

#[test]
fn slices_return_to_the_frame_while_work_is_left() {
    let mut left = 40;
    let mut runner = slices::Runner::start(Box::new(move || {
        sleep(Duration::from_millis(1));
        left -= 1;
        if left == 0 {
            Step::Done("done")
        } else {
            Step::Working(0.5)
        }
    }));
    let mut frames = 1;
    while runner.state() != State::Done("done") {
        frames += 1;
    }
    assert!(
        frames > 2,
        "forty milliseconds of work took {frames} frames"
    );
}
