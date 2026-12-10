//! Looping playback over a region set from the selection or the Timeline (audio.looping).

#[cfg(test)]
mod tests;

use crate::model::project::Project;
use crate::model::session::{Command, Request};
use crate::model::transport::State;
use crate::shared::json::Json;
use eframe::egui::{Key, KeyboardShortcut, Modifiers, Ui};
use openware_native::text::t;
use openware_native::{icons, ui};

/// The shortcut of Enable Looping, which its button's tooltip shows.
const LOOPING_KEYS: KeyboardShortcut = KeyboardShortcut::new(Modifiers::NONE, Key::L);

pub const COMMANDS: [Command; 6] = [
    Command::new("transport.looping", looping),
    Command::new("transport.clear-loop", clear_loop),
    Command::new("transport.loop-to-selection", loop_to_selection),
    Command::new("transport.loop-in", loop_in),
    Command::new("transport.loop-out", loop_out),
    Command::new("transport.loop-region", loop_region),
];

/// The loop region Enable Looping sets when there is none and only the cursor is set: the first
/// four seconds.
const FIRST_SECONDS: (f64, f64) = (0.0, 4.0);

/// Turns looping on, as `on` says, or off; without `on`, flips it. Turning it on without a loop
/// region sets one to the selected time, or to the first four seconds when only the cursor is set.
fn looping(project: &mut Project, args: &Json) -> Result<Json, String> {
    let transport = &mut project.transport;
    transport.looping = match args.get("on") {
        Some(Json::Bool(on)) => *on,
        _ => !transport.looping,
    };
    let (start, end) = (project.selection.start, project.selection.end);
    let empty = transport.loop_region.is_none_or(|(from, to)| to <= from);
    if transport.looping && empty {
        let selected = (start, end);
        transport.loop_region = Some(if end > start { selected } else { FIRST_SECONDS });
    }
    Ok(Json::Null)
}

/// Removes the loop region and turns looping off.
fn clear_loop(project: &mut Project, _: &Json) -> Result<Json, String> {
    (project.transport.loop_region, project.transport.looping) = (None, false);
    Ok(Json::Null)
}

/// Sets the loop region to the selected time and turns looping on; with only the cursor set, it
/// changes nothing.
fn loop_to_selection(project: &mut Project, _: &Json) -> Result<Json, String> {
    set_loop(project, project.selection.start, project.selection.end);
    Ok(Json::Null)
}

/// Sets the loop region from `from` to `to`, whichever comes first, no earlier than 0 s, and turns
/// looping on; an empty region changes nothing.
fn set_loop(project: &mut Project, from: f64, to: f64) {
    let (start, end) = (from.min(to).max(0.0), from.max(to));
    if end > start {
        let transport = &mut project.transport;
        (transport.loop_region, transport.looping) = (Some((start, end)), true);
    }
}

/// Where Set Loop In and Set Loop Out put an edge of the loop region: at the play head while
/// playing, else at the cursor.
fn here(project: &Project) -> f64 {
    match project.transport.state {
        State::Stopped => project.selection.start,
        _ => project.transport.position,
    }
}

/// Sets the loop region's start at the cursor, or at the play head while playing; its end moves
/// along when it would come before the start.
fn loop_in(project: &mut Project, _: &Json) -> Result<Json, String> {
    let at = here(project);
    let end = project.transport.loop_region.map_or(at, |(_, end)| end);
    project.transport.loop_region = Some((at, end.max(at)));
    Ok(Json::Null)
}

/// Sets the loop region's end at the cursor, or at the play head while playing; its start moves
/// along when it would come after the end.
fn loop_out(project: &mut Project, _: &Json) -> Result<Json, String> {
    let at = here(project);
    let start = project.transport.loop_region.map_or(at, |(start, _)| start);
    project.transport.loop_region = Some((start.min(at), at));
    Ok(Json::Null)
}

/// Sets the loop region from `start` to `end` and turns looping on, as dragging in the Timeline
/// does.
fn loop_region(project: &mut Project, args: &Json) -> Result<Json, String> {
    let time = |name| args.get(name).and_then(Json::as_f64);
    let (start, end) = time("start")
        .zip(time("end"))
        .ok_or("The loop region needs a start and an end.")?;
    set_loop(project, start, end);
    Ok(Json::Null)
}

/// The Transport toolbar's Enable Looping, a toggle icon button pressed while looping is on; the
/// command it asks for when pressed.
pub fn looping_button(ui: &mut Ui, project: &Project) -> Option<Request> {
    let on = project.transport.looping;
    let button = ui::toggle_icon_button(
        ui,
        icons::REPEAT,
        &t("Enable Looping"),
        on,
        Some(&LOOPING_KEYS),
    );
    button
        .clicked()
        .then_some(("transport.looping", Json::Null))
}
