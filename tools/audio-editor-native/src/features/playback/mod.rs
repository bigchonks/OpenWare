//! Playing, pausing and stopping, and seeing where the play head is (audio.playback), with
//! recording onto a track (audio.record).
//! Also audio.play-around, audio.scrub and audio.timer-record.

mod record;
#[cfg(test)]
mod record_tests;
mod scrub;
#[cfg(test)]
mod tests;
mod timer;
mod timer_dialog;
mod toolbar;

use crate::model::project::Project;
use crate::model::transport::State;
use crate::model::{session::Command, timer::Timer};
use crate::shared::json::Json;
use eframe::egui::Ui;

pub use record::{RECORD_COMMANDS, record_button};
pub use scrub::{scrub_ruler_strip, scrubbing_menu, transport_keys};
pub use timer_dialog::{timer_dialogs, timer_item, timer_open};
pub use toolbar::{audio_position, transport_toolbar};

pub const COMMANDS: [Command; 20] = [
    Command::new("transport.play", play),
    Command::new("transport.play-once", play_once),
    Command::new("transport.pause", pause),
    Command::new("transport.stop", stop),
    Command::new("transport.play-set-cursor", play_set_cursor),
    Command::new("transport.wait", wait),
    Command::new("cursor.project-start", project_start),
    Command::new("cursor.project-end", project_end),
    Command::new("select.to-project-start", select_to_start),
    Command::new("select.to-project-end", select_to_end),
    Command::new("transport.play-cut-preview", scrub::play_cut_preview),
    Command::new("transport.seek-forward", scrub::seek_forward),
    Command::new("transport.seek-back", scrub::seek_back),
    Command::new("transport.scrub-ruler", scrub::scrub_ruler),
    Command::new("transport.scrub-to", scrub::scrub_to),
    Command::new("transport.scrub-forwards", scrub::scrub_forwards),
    Command::new("transport.scrub-backwards", scrub::scrub_backwards),
    Command::devices("transport.timer-record", timer::timer_record),
    Command::new("timer.stop", timer::timer_stop),
    Command::new("timer.cancel", timer::timer_cancel),
];

/// Plays the selected time, or from the cursor to the project's end when only the cursor is set,
/// or the loop region while looping is on; while playing or paused, stops.
fn play(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.play(1.0);
    Ok(Json::Null)
}

/// Plays as transport.play does but once, even while looping is on; while playing, stops.
fn play_once(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.play_once(1.0);
    Ok(Json::Null)
}

/// Pauses playback or recording, or resumes it from the same place.
fn pause(project: &mut Project, _: &Json) -> Result<Json, String> {
    let recording = project.recording.is_some();
    let transport = &mut project.transport;
    transport.state = match transport.state {
        State::Playing | State::Recording => State::Paused,
        State::Paused if recording => State::Recording,
        State::Paused => State::Playing,
        State::Stopped => State::Stopped,
    };
    Ok(Json::Null)
}

/// Stops playback or recording. Playing leaves the cursor where it was, so it is back where
/// playback started.
fn stop(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.stop();
    Ok(Json::Null)
}

/// Plays as transport.play does; while playing or paused, stops with the cursor at the play head.
fn play_set_cursor(project: &mut Project, args: &Json) -> Result<Json, String> {
    if project.transport.state == State::Stopped {
        return play(project, args);
    }
    let at = project.transport.position;
    (project.selection.start, project.selection.end) = (at, at);
    stop(project, args)
}

/// Lets playback or recording run on for `seconds`; the headless session's clock moves only with
/// this.
fn wait(project: &mut Project, args: &Json) -> Result<Json, String> {
    let seconds = args.get("seconds").and_then(Json::as_f64);
    let seconds = seconds.filter(|seconds| *seconds >= 0.0);
    let seconds = seconds.ok_or("How long to wait is not a number of seconds.")?;
    project.advance(seconds);
    Ok(Json::Null)
}

/// Runs the interface's clock in real time: while playing or recording, the play head moves on by
/// the time since the frame before, kept in `last`, and the window draws again.
/// Also while a timer recording counts down. It stands still while a recording is `waiting` for its
/// device.
pub fn run_clock(ui: &Ui, project: &mut Project, last: &mut Option<f64>, waiting: bool) {
    let timing = project.timer.as_ref().and_then(Timer::phase).is_some();
    if !timing && !matches!(project.transport.state, State::Playing | State::Recording) {
        *last = None;
        return;
    }
    if waiting {
        *last = None;
        ui.ctx().request_repaint();
        return;
    }
    let now = ui.input(|input| input.time);
    project.advance(now - last.replace(now).unwrap_or(now));
    ui.ctx().request_repaint();
}

/// Moves the cursor to the project's start.
fn project_start(project: &mut Project, _: &Json) -> Result<Json, String> {
    (project.selection.start, project.selection.end) = (0.0, 0.0);
    Ok(Json::Null)
}

/// Moves the cursor to the project's end.
fn project_end(project: &mut Project, _: &Json) -> Result<Json, String> {
    let end = project.end();
    (project.selection.start, project.selection.end) = (end, end);
    Ok(Json::Null)
}

/// Extends the selection from the cursor to the project's start.
fn select_to_start(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.selection.start = 0.0;
    Ok(Json::Null)
}

/// Extends the selection from the cursor to the project's end.
fn select_to_end(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.selection.end = project.end().max(project.selection.start);
    Ok(Json::Null)
}
