//! The Edit toolbar's zoom buttons, each track's Collapse button, and the mouse wheel over the
//! track area.

use crate::model::project::{Track, View};
use crate::model::session::Request;
use crate::shared::json::Json;
use crate::shared::keys::{ctrl, shift};
use crate::shared::tool_buttons::{ToolButton, tool_buttons};
use eframe::egui::{Event, Key, MouseWheelUnit, Rect, Ui};
use openware_native::text::t;
use openware_native::{icons, ui};

/// The Edit toolbar's zoom buttons.
const BUTTONS: [ToolButton; 5] = [
    (icons::ZOOM_IN, "Zoom In", ctrl(Key::Num1), "view.zoom-in"),
    (
        icons::ZOOM_OUT,
        "Zoom Out",
        ctrl(Key::Num3),
        "view.zoom-out",
    ),
    (
        icons::SCAN_SEARCH,
        "Zoom to Selection",
        ctrl(Key::E),
        "view.zoom-selection",
    ),
    (
        icons::MOVE_HORIZONTAL,
        "Fit to Width",
        ctrl(Key::F),
        "view.fit-width",
    ),
    (
        icons::SEARCH,
        "Zoom Toggle",
        shift(Key::Z),
        "view.zoom-toggle",
    ),
];

/// The Edit toolbar's zoom buttons, each with its name and shortcut as its tooltip; the command
/// of the one pressed.
pub fn edit_toolbar(ui: &mut Ui) -> Option<Request> {
    tool_buttons(ui, &BUTTONS)
}

/// The Collapse button of the track at `index`, Expand while it is collapsed.
pub fn collapse_button(ui: &mut Ui, track: &Track, index: usize) -> Option<Request> {
    let (icon, name) = match track.collapsed {
        true => (icons::CHEVRONS_UP_DOWN, t("Expand")),
        false => (icons::CHEVRONS_DOWN_UP, t("Collapse")),
    };
    let clicked = ui::small_icon_button(ui, icon, &name).clicked();
    let track = Json::object([("track", Json::Number(index as f64))]);
    clicked.then_some(("track.collapse", track))
}

/// The mouse wheel over the timeline part of the track area, `rect`: with Ctrl it zooms about
/// the time under the pointer, in on wheel up; turned sideways, or with Shift, it scrolls the
/// timeline. The wheel alone scrolls the tracks, as the track area's scroll area does.
pub fn wheel(ui: &Ui, rect: Rect, view: &mut View) -> Option<Request> {
    let pointer = ui
        .input(|input| input.pointer.hover_pos())
        .filter(|at| rect.contains(*at))?;
    let seconds_per_pixel = (view.end - view.start) / view.width;
    let sideways = ui.input(|input| input.smooth_scroll_delta.x);
    if sideways != 0.0 {
        let start = (view.start - f64::from(sideways) * seconds_per_pixel).max(0.0);
        (view.start, view.end) = (start, start + (view.end - view.start));
    }
    let notches = |event: &Event| match event {
        Event::MouseWheel {
            unit,
            delta,
            modifiers,
            ..
        } if modifiers.command => Some(match unit {
            MouseWheelUnit::Point => delta.y / 50.0,
            _ => delta.y,
        }),
        _ => None,
    };
    let steps: f32 = ui.input(|input| input.events.iter().filter_map(notches).sum());
    let time = view.time(f64::from(pointer.x - rect.left()));
    let args = Json::object([
        ("time", Json::Number(time)),
        ("steps", Json::Number(steps.into())),
    ]);
    (steps != 0.0).then_some(("view.zoom-about", args))
}
