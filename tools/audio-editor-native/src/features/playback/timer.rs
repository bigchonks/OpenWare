//! Timer recording commands (audio.timer-record).

use crate::model::{devices::Devices, project::Project, timer::Timer};
use crate::shared::date_time::{date_time, parse_date_time};
use crate::shared::{json::Json, time::format_time, time::parse_time};

/// Records `duration` s from `start`, then auto-saves.
pub(super) fn timer_record(
    devices: &mut Devices,
    project: &mut Project,
    args: &Json,
) -> Result<Json, String> {
    project.can_record(devices)?;
    let seconds = |name| args.get(name).and_then(Json::as_f64).filter(|x| *x >= 0.0);
    let duration = seconds("duration").filter(|x| *x > 0.0);
    let duration = duration.ok_or("The duration is not a number of seconds.")?;
    let saved = args
        .get("automaticSave")
        .and_then(Json::as_str)
        .map(project_file);
    let exported = args.get("automaticExport").filter(|x| **x != Json::Null);
    project.timer = Some(Timer {
        recording: false,
        left: seconds("start").unwrap_or(0.0),
        duration,
        input: (devices.input.clone(), devices.channels),
        files: saved.into_iter().chain(exported.cloned()).collect(),
        made: None,
    });
    Ok(Json::Null)
}

/// Ends it now, keeping the take; before the start, drops it.
pub(super) fn timer_stop(project: &mut Project, _: &Json) -> Result<Json, String> {
    match recording(project)? {
        true => project.stop(),
        false => project.timer = None,
    }
    Ok(Json::Null)
}

/// Cancels it, skipping the saves.
pub(super) fn timer_cancel(project: &mut Project, _: &Json) -> Result<Json, String> {
    let recording = recording(project)?;
    project.timer = None;
    if recording {
        project.stop();
    }
    Ok(Json::Null)
}

fn recording(project: &Project) -> Result<bool, String> {
    let phase = project.timer.as_ref().and_then(Timer::phase);
    let none = || "There is no timer recording.".into();
    phase.map(|x| x == "recording").ok_or_else(none)
}

/// Project save options for `name`.
pub(super) fn project_file(name: &str) -> Json {
    Json::object([("format", "project".into()), ("name", name.into())])
}

/// Audio save options for `name`, by extension, else WAV.
pub(super) fn audio_file(name: &str) -> Json {
    let format = name.rsplit_once('.').map(|(_, x)| x.to_lowercase());
    let format = format.unwrap_or_else(|| "wav".into());
    Json::object([("name", name.into()), ("format", format.as_str().into())])
}

/// Syncs the end, or the duration if `typed` is the end.
pub(super) fn keep_in_step(times: &mut [String; 3], typed: usize) {
    let (start, end) = (parse_date_time(&times[0]), parse_date_time(&times[1]));
    match (typed, start, end, parse_time(&times[2])) {
        (1, Some(start), Some(end), _) => times[2] = format_time((end - start).max(0.0)),
        (0 | 2, Some(start), _, Some(duration)) => times[1] = date_time(start + duration),
        _ => {}
    }
}
