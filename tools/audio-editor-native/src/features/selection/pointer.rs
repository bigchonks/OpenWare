//! Selecting with the pointer in the track area: on the tracks' names and along their timelines.
//! Grid snapping (audio.snapping); Tools toolbar (audio.envelope, audio.draw, audio.multi-tool).

use super::{edge, select_time};
use crate::model::grid::SNAP_TO;
use crate::model::project::{Project, Track, View};
use crate::model::session::{Command, Request};
use crate::shared::json::Json::{self, Bool, Number};
use crate::shared::json::switched;
use crate::shared::keys::key;
use crate::shared::text::translate;
use eframe::egui::{Key, KeyboardShortcut, Rect, Response, Sense, Ui, Vec2};
use openware_native::text::t;
use openware_native::{icons, ui};

/// The track's name as a toggle button, pressed while the track is selected: a click selects the
/// track alone, Ctrl and a click adds or removes it, and Shift and a click selects every track from
/// the one whose name was clicked last. Then the button's response, which also senses a drag.
pub fn name_button(ui: &mut Ui, track: &Track, index: usize) -> NameButton {
    let button = ui::toggle_button(ui, &track.name, track.selected);
    let request = button.clicked().then(|| select_track(ui, index));
    let dragging = ui.interact(button.rect, button.id.with("drag"), Sense::drag());
    (request, button.union(dragging))
}

/// A track's name button's request, if it asks for one, and its response.
type NameButton = (Option<Request>, Response);

/// The selection of the track at `index` its name button asks for, by the modifiers held.
fn select_track(ui: &Ui, index: usize) -> Request {
    let modifiers = ui.input(|input| input.modifiers);
    let mode = match (modifiers.shift, modifiers.command) {
        (true, _) => "range",
        (false, true) => "toggle",
        (false, false) => "single",
    };
    let track = Number(index as f64);
    let args = Json::object([("track", track), ("mode", mode.into())]);
    ("track.select", args)
}

/// What the pointer asks of the tracks' timelines, each given as the rect and response of its
/// audio, top first: a drag selects the time it crosses on the tracks it crosses, a click puts the
/// cursor on a track, and Shift and a click moves the nearer edge of the selection there.
pub fn track_pointer(ui: &Ui, lanes: &[(Rect, Response)], view: &View) -> Option<Request> {
    let moved =
        |response: &Response| response.drag_started() || response.drag_delta() != Vec2::ZERO;
    let acts = |response: &Response| response.clicked() || (response.dragged() && moved(response));
    let lane = lanes.iter().position(|(_, response)| acts(response))?;
    let (rect, response) = &lanes[lane];
    let at = response.interact_pointer_pos()?;
    let time = |x: f32| Number(view.time(f64::from(x - rect.left())).max(0.0));
    let shift = ui.input(|input| input.modifiers.shift);
    if response.clicked() && shift {
        return Some(("select.extend", Json::object([("to", time(at.x))])));
    }
    let origin = ui.input(|input| input.pointer.press_origin());
    let from = origin.filter(|_| response.dragged()).unwrap_or(at);
    let over = lanes.iter().position(|(rect, _)| at.y < rect.bottom());
    let over = over.unwrap_or(lanes.len() - 1);
    let tracks = (lane.min(over)..=lane.max(over)).map(|track| Number(track as f64));
    let args = [
        ("start", time(from.x)),
        ("end", time(at.x)),
        ("tracks", tracks.collect()),
    ];
    Some(("select.drag", Json::object(args)))
}

pub const SNAP_COMMANDS: [Command; 4] = [
    Command::new("view.snap", snap),
    Command::new("view.snap-to", snap_to),
    Command::new("select.snap-mode", snap_mode),
    Command::new("select.drag", drag),
];

/// select.snap-mode names.
const MODES: [&str; 3] = ["off", "nearest", "prior"];

/// Sets or flips snapping; turning on keeps prior, else nearest.
fn snap(project: &mut Project, args: &Json) -> Result<Json, String> {
    let grid = &mut project.grid;
    grid.snap = match (switched(args, grid.snap != "off"), grid.snap) {
        (false, _) => "off",
        (true, "off") => "nearest",
        (true, kept) => kept,
    };
    Ok(Json::Null)
}

/// Sets Snap to by lowercase name.
fn snap_to(project: &mut Project, args: &Json) -> Result<Json, String> {
    let to = args.get("to").and_then(Json::as_str).unwrap_or_default();
    let index = SNAP_TO
        .iter()
        .position(|(name, _)| name.to_lowercase() == to);
    project.grid.to = index.ok_or_else(|| format!("{to} is not a grid to snap to."))?;
    Ok(Json::Null)
}

fn snap_mode(project: &mut Project, args: &Json) -> Result<Json, String> {
    let mode = args.get("mode").and_then(Json::as_str).unwrap_or_default();
    let known = MODES.into_iter().find(|known| *known == mode);
    project.grid.snap = known.ok_or_else(|| format!("{mode} is not a way to snap."))?;
    Ok(Json::Null)
}

/// Selects with snapped edges.
fn drag(project: &mut Project, args: &Json) -> Result<Json, String> {
    let (grid, rate) = (project.grid, project.rate);
    let snapped = |name| -> Result<Json, String> {
        let time = edge(args, name)?.map(|time| grid.snapped(time, rate));
        Ok(time.map_or(Json::Null, Json::Number))
    };
    let tracks = args.get("tracks").cloned().unwrap_or(Json::Null);
    let edges = [("start", snapped("start")?), ("end", snapped("end")?)];
    select_time(
        project,
        &Json::object(edges.into_iter().chain([("tracks", tracks)])),
    )
}

/// Snap checkbox and Snap to combobox.
pub fn snapping_toolbar(ui: &mut Ui, project: &Project) -> Option<Request> {
    let grid = &project.grid;
    let mut on = grid.snap != "off";
    let switch = ui::checkbox(ui, &t("Snap"), &mut on).changed();
    let names = SNAP_TO.map(|(name, _)| translate(name));
    let names = names.each_ref().map(String::as_str);
    let chosen = ui::dropdown(ui, &t("Snap to"), &names, grid.to).map(|index| {
        let to = SNAP_TO[index].0.to_lowercase();
        ("view.snap-to", Json::object([("to", to.as_str().into())]))
    });
    let snap = switch.then(|| ("view.snap", Json::object([("on", Bool(on))])));
    snap.or(chosen)
}

pub const TOOL_COMMANDS: [Command; 4] = [
    Command::new("tool.selection", |project, _| choose(project, 0)),
    Command::new("tool.envelope", |project, _| choose(project, 1)),
    Command::new("tool.draw", |project, _| choose(project, 2)),
    Command::new("tool.multi", |project, _| choose(project, 3)),
];

/// Each tool: its command, its state() name, its button's icon and name, and its shortcut.
const TOOLS: [(&str, &str, char, &str, Option<KeyboardShortcut>); 4] = [
    (
        "tool.selection",
        "select",
        icons::TEXT_CURSOR,
        "Selection Tool",
        key(Key::F1),
    ),
    (
        "tool.envelope",
        "envelope",
        icons::SPLINE,
        "Envelope Tool",
        key(Key::F2),
    ),
    (
        "tool.draw",
        "draw",
        icons::PENCIL,
        "Draw Tool",
        key(Key::F3),
    ),
    (
        "tool.multi",
        "multi",
        icons::ASTERISK,
        "Multi-Tool",
        key(Key::F6),
    ),
];

fn choose(project: &mut Project, index: usize) -> Result<Json, String> {
    project.view.tool = TOOLS[index].1;
    Ok(Json::Null)
}

/// The Tools toolbar's toggle buttons, the chosen tool's pressed; the clicked tool's command.
pub fn tools_toolbar(ui: &mut Ui, view: &View) -> Option<Request> {
    let mut chosen = None;
    for (command, tool, icon, name, keys) in TOOLS {
        let on = view.tool == tool;
        if ui::toggle_icon_button(ui, icon, &translate(name), on, keys.as_ref()).clicked() {
            chosen = Some((command, Json::Null));
        }
    }
    chosen
}
