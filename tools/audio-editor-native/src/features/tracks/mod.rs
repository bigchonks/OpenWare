//! Adding, removing, renaming and reordering tracks (audio.tracks), with the commands that change
//! a track's channels, sample format and rate and mix tracks down (audio.track-format), and label
//! tracks with their labels (audio.labels), which label files bring in and save
//! (audio.label-files).
//! Also the Label Editor (audio.label-editor).

mod channels;
mod dialogs;
mod focus;
#[cfg(test)]
mod focus_tests;
mod format;
mod format_menu;
#[cfg(test)]
mod format_tests;
mod label_editor;
mod label_files;
#[cfg(test)]
mod label_files_tests;
mod label_lane;
mod label_text;
mod labels;
#[cfg(test)]
mod labels_tests;
mod panel;
#[cfg(test)]
mod tests;
mod time_track;

pub use channels::CHANNEL_COMMANDS;
pub use dialogs::{start_resample, start_volume, track_dialog_open};
pub use focus::{FOCUS_COMMANDS, track_focus};
pub use format::{FORMAT_COMMANDS, wave_color};
pub use label_editor::start_label_editor;
pub use label_files::{LabelFile, choose_label_file, take_chosen_labels};
pub use label_lane::label_lane;
pub use label_text::{begin_label_text, type_to_label, typing_item};
pub use labels::LABEL_COMMANDS;
pub use panel::{delete_button, drag_track, empty_area, open_menu, panel_clicks, track_menu};
pub use time_track::{speed_drag, time_lane};

use crate::model::project::Project;
use crate::model::session::{Command, Request};
use crate::shared::json::Json;
use eframe::egui::Ui;

pub const COMMANDS: [Command; 12] = [
    Command::new("tracks.add-mono", add_mono),
    Command::new("tracks.add-stereo", add_stereo),
    Command::new("tracks.remove", remove_selected),
    Command::new("track.delete", delete),
    Command::new("track.rename", rename),
    Command::new("track.move-up", move_up),
    Command::new("track.move-down", move_down),
    Command::new("track.move-top", move_top),
    Command::new("track.move-bottom", move_bottom),
    Command::new("track.move", move_track),
    Command::new("tracks.add-time", time_track::add_time),
    Command::new("track.speed-point", time_track::speed_point),
];

/// Adds open track dialogs' requests; `keys` lets Shift+G open Gain.
pub fn track_dialogs(ui: &Ui, keys: bool, project: &Project, requests: &mut Vec<Request>) {
    let named = dialogs::name_dialog(ui);
    let gain = dialogs::gain_dialog(ui, keys, project);
    let volume = dialogs::volume_dialog(ui);
    let dialogs = [named, gain, dialogs::rate_dialogs(ui), volume];
    let labels = label_editor::label_editor(ui, project);
    requests.extend(dialogs.into_iter().chain([labels]).flatten());
}

/// The arguments of a command on the track at `track`.
fn track_args(track: usize) -> Json {
    Json::object([("track", Json::Number(track as f64))])
}

/// The index of the track `args` names.
fn target(project: &Project, args: &Json) -> Result<usize, String> {
    let index = args.get("track").and_then(Json::as_index);
    let index = index.filter(|index| *index < project.tracks.len());
    index.ok_or_else(|| "There is no such track.".to_string())
}

fn add_mono(project: &mut Project, _: &Json) -> Result<Json, String> {
    add_empty(project, 1)
}

fn add_stereo(project: &mut Project, _: &Json) -> Result<Json, String> {
    add_empty(project, 2)
}

/// Adds an empty track of `channels` channels at the end, named after the default name and the
/// first number no track's name has, such as Audio 1, and selects it alone.
fn add_empty(project: &mut Project, channels: usize) -> Result<Json, String> {
    project.add_new_track(channels);
    project.push_step("New Track", "Created new audio track".to_string());
    Ok(Json::Null)
}

/// Removes the selected tracks. The focus stays on its track, or moves to the next one kept.
fn remove_selected(project: &mut Project, _: &Json) -> Result<Json, String> {
    let removed_before = |at: usize| project.tracks[..at].iter().filter(|track| track.selected);
    project.focus = project.focused().map(|at| at - removed_before(at).count());
    project.tracks.retain(|track| !track.selected);
    project.selection.anchor = None;
    project.push_step("Remove Track", "Removed the selected tracks".to_string());
    Ok(Json::Null)
}

/// Removes the track `args` names. The focus stays on its track, or moves to the next one.
fn delete(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = target(project, args)?;
    let removed = project.tracks.remove(index);
    project.focus = project.focus.map(|at| if at > index { at - 1 } else { at });
    project.selection.anchor = None;
    let description = format!("Removed track '{}'", removed.name);
    project.push_step("Remove Track", description);
    Ok(Json::Null)
}

/// Gives the track `args` names its `name`.
fn rename(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = target(project, args)?;
    let name = args.get("name").and_then(Json::as_str);
    let name = name.ok_or("track.rename needs the track's new name.")?;
    let old = std::mem::replace(&mut project.tracks[index].name, name.to_string());
    project.push_step("Name Change", format!("Renamed '{old}' to '{name}'"));
    Ok(Json::Null)
}

fn move_up(project: &mut Project, args: &Json) -> Result<Json, String> {
    move_to(project, args, |at, _| at.saturating_sub(1))
}

fn move_down(project: &mut Project, args: &Json) -> Result<Json, String> {
    move_to(project, args, |at, last| (at + 1).min(last))
}

fn move_top(project: &mut Project, args: &Json) -> Result<Json, String> {
    move_to(project, args, |_, _| 0)
}

fn move_bottom(project: &mut Project, args: &Json) -> Result<Json, String> {
    move_to(project, args, |_, last| last)
}

/// Moves the track `args` names to the index `to`, as dragging its name does.
fn move_track(project: &mut Project, args: &Json) -> Result<Json, String> {
    let to = args.get("to").and_then(Json::as_index);
    let to = to.ok_or("track.move needs the index the track ends up at.")?;
    move_to(project, args, |_, last| to.min(last))
}

/// Moves the track `args` names to the index `place` gives from its index and the last index.
fn move_to(
    project: &mut Project,
    args: &Json,
    place: impl FnOnce(usize, usize) -> usize,
) -> Result<Json, String> {
    let from = target(project, args)?;
    let to = place(from, project.tracks.len() - 1);
    if to == from {
        return Ok(Json::Null);
    }
    project.focus = project.focused().map(|at| moved_index(at, from, to));
    let track = project.tracks.remove(from);
    let description = format!("Moved '{}' to place {}", track.name, to + 1);
    project.tracks.insert(to, track);
    project.selection.anchor = None;
    project.push_step("Move Track", description);
    Ok(Json::Null)
}

/// Where the track at `index` is once the track at `from` moves to `to`.
fn moved_index(index: usize, from: usize, to: usize) -> usize {
    match index {
        _ if index == from => to,
        _ if from < index && index <= to => index - 1,
        _ if to <= index && index < from => index + 1,
        _ => index,
    }
}
