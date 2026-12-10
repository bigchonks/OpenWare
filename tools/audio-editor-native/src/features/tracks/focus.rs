//! Moving the keyboard focus between tracks and acting on the focused track (audio.track-focus):
//! its commands, and the keys and clicks of the track area that move it.

use super::{panel::TRACK_MENU, target, track_args};
use crate::model::project::Project;
use crate::model::session::{Command, Request};
use crate::shared::json::Json;
use eframe::egui::{EventFilter, Id, Key, Modifiers, Rect, Ui};

pub const FOCUS_COMMANDS: [Command; 7] = [
    Command::new("track.focus", focus),
    Command::new("focus.previous", previous),
    Command::new("focus.next", next),
    Command::new("focus.previous-select", previous_select),
    Command::new("focus.next-select", next_select),
    Command::new("focus.toggle", toggle),
    Command::new("track.menu", menu),
];

/// The keys of the track area while a track has the focus, with the commands they run: Shift
/// with Up or Down also selects, so those come first.
const KEYS: [(Modifiers, Key, &str); 5] = [
    (Modifiers::SHIFT, Key::ArrowUp, "focus.previous-select"),
    (Modifiers::SHIFT, Key::ArrowDown, "focus.next-select"),
    (Modifiers::NONE, Key::ArrowUp, "focus.previous"),
    (Modifiers::NONE, Key::ArrowDown, "focus.next"),
    (Modifiers::NONE, Key::Enter, "focus.toggle"),
];

/// Gives the track `args` names the keyboard focus.
fn focus(project: &mut Project, args: &Json) -> Result<Json, String> {
    project.focus = Some(target(project, args)?);
    Ok(Json::Null)
}

fn previous(project: &mut Project, _: &Json) -> Result<Json, String> {
    step(project, -1, false)
}

fn next(project: &mut Project, _: &Json) -> Result<Json, String> {
    step(project, 1, false)
}

fn previous_select(project: &mut Project, _: &Json) -> Result<Json, String> {
    step(project, -1, true)
}

fn next_select(project: &mut Project, _: &Json) -> Result<Json, String> {
    step(project, 1, true)
}

/// Moves the focus `by` tracks, stopping at the first and the last unless Preferences says the
/// focus cycles, and while `select` also selects the track it leaves and the one it reaches.
/// While no track has the focus, the first one takes it.
fn step(project: &mut Project, by: isize, select: bool) -> Result<Json, String> {
    let count = project.tracks.len();
    if count == 0 {
        return Ok(Json::Null);
    }
    let from = project.focused();
    let to = from.map_or(0, |from| reached(from, by, (count, project.focus_cycles())));
    if select {
        let ends = from.into_iter().chain([to]);
        ends.for_each(|at| project.tracks[at].selected = true);
    }
    project.focus = Some(to);
    Ok(Json::Null)
}

/// The track `by` tracks from `from` among `count`: past the last it is the first again while
/// `cycles`, else the first or the last.
fn reached(from: usize, by: isize, (count, cycles): (usize, bool)) -> usize {
    match cycles {
        true => (from as isize + by).rem_euclid(count as isize) as usize,
        false => from.saturating_add_signed(by).min(count - 1),
    }
}

/// Adds the focused track to the selected tracks, or removes it from them.
fn toggle(project: &mut Project, _: &Json) -> Result<Json, String> {
    if let Some(track) = project.focused().map(|at| &mut project.tracks[at]) {
        track.selected = !track.selected;
    }
    Ok(Json::Null)
}

/// Opens the Track menu of the track `args` names, or of the focused track, giving that track the
/// focus; then the names of the menu's items in order. Without either it changes nothing.
fn menu(project: &mut Project, args: &Json) -> Result<Json, String> {
    let track = match args.get("track") {
        None | Some(Json::Null) => project.focused(),
        Some(_) => Some(target(project, args)?),
    };
    let Some(track) = track else {
        return Ok(Json::Null);
    };
    project.focus = Some(track);
    let names = TRACK_MENU.iter().map(|(name, _)| Json::from(*name));
    Ok(names.collect())
}

/// The keyboard focus of the track area `area`, whose track groups are `groups`, top first, with
/// the index of the focused track: a click in a track's group gives it the focus, and while the
/// track area or a group has the keyboard focus the focused track's group holds it and the keys
/// of `KEYS` work. Then the commands that asks for.
pub fn track_focus(ui: &Ui, area: Id, groups: &[(Id, Rect)], focus: Option<usize>) -> Vec<Request> {
    let focused = ui.memory(|memory| memory.focused());
    let ours = |id: Id| id == area || groups.iter().any(|(group, _)| *group == id);
    if !focused.is_none_or(ours) || !ui.memory(|memory| memory.allows_interaction(ui.layer_id())) {
        return Vec::new();
    }
    let pressed = pressed_group(ui, groups);
    let track = match (pressed, focused) {
        (Some(track), _) => track,
        (None, None) => return Vec::new(),
        (None, Some(_)) => focus.unwrap_or(0),
    };
    let Some((group, _)) = groups.get(track) else {
        return Vec::new();
    };
    hold_focus(ui, *group);
    let moved = (focus != Some(track)).then(|| ("track.focus", track_args(track)));
    let keys = pressed.is_none().then(|| pressed_keys(ui));
    moved
        .into_iter()
        .chain(keys.into_iter().flatten())
        .collect()
}

/// The index of the group among `groups` where a mouse button went down or up this frame, on
/// the track area's own layer, if one did: the release too, as egui takes the keyboard focus from
/// a widget when the pointer clicks another.
fn pressed_group(ui: &Ui, groups: &[(Id, Rect)]) -> Option<usize> {
    let pointer = ui.input(|input| input.pointer.clone());
    let changed = pointer.any_pressed() || pointer.any_released();
    let at = pointer.interact_pos().filter(|_| changed)?;
    let ours = ui.ctx().layer_id_at(at) == Some(ui.layer_id());
    ours.then(|| groups.iter().position(|(_, rect)| rect.contains(at)))?
}

/// Gives the group `id` the keyboard focus, keeping the arrow keys for the track area instead of
/// moving the focus to another control.
fn hold_focus(ui: &Ui, id: Id) {
    let filter = EventFilter {
        horizontal_arrows: true,
        vertical_arrows: true,
        ..EventFilter::default()
    };
    ui.memory_mut(|memory| {
        memory.request_focus(id);
        memory.set_focus_lock_filter(id, filter);
    });
}

/// The commands of the keys of `KEYS` pressed this frame.
fn pressed_keys(ui: &Ui) -> Vec<Request> {
    let pressed = |modifiers, key| ui.input_mut(|input| input.consume_key(modifiers, key));
    let keys = KEYS
        .iter()
        .filter(|(modifiers, key, _)| pressed(*modifiers, *key));
    keys.map(|(_, _, command)| (*command, Json::Null)).collect()
}
