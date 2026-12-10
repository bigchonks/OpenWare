//! Scrubbing (audio.scrub); Play Cut Preview and seeking (audio.play-around).

use crate::model::{project::Project, session::Request, transport::State};
use crate::shared::json::{Json, checked, switched};
use crate::shared::part::sensing_region;
use crate::shared::text::translate;
use eframe::egui::{Event, Id, Key, Modifiers, Panel, Sense, Ui, Vec2};
use openware_native::text::t;
use openware_native::ui;

const HELD_KEYS: [(Key, &str); 2] = [
    (Key::I, "transport.scrub-forwards"),
    (Key::U, "transport.scrub-backwards"),
];

/// Toggles the Scrub ruler.
pub(super) fn scrub_ruler(project: &mut Project, args: &Json) -> Result<Json, String> {
    project.view.scrub_ruler = switched(args, project.view.scrub_ruler);
    Ok(Json::Null)
}

/// Scrubs to `time`, holding the play head there. While the play head is pinned and Always
/// scrub unpinned is off, the view keeps it in the middle.
pub(super) fn scrub_to(project: &mut Project, args: &Json) -> Result<Json, String> {
    let time = args.get("time").and_then(Json::as_f64);
    let time = time.ok_or("Where to scrub to is not a time.")?;
    let time = time.clamp(0.0, project.end());
    let transport = project.transport;
    if transport.state != State::Playing || transport.rate != 0.0 {
        project.play_span((time, project.end()), 0.0, false);
    }
    project.transport.position = time;
    let unpinned = project.preferences.checked("alwaysScrubUnpinned");
    if transport.continuous && !unpinned {
        let view = &mut project.view;
        view.show(view.end - view.start, time, 0.5);
    }
    Ok(Json::Null)
}

/// Plays forward while I is held.
pub(super) fn scrub_forwards(project: &mut Project, args: &Json) -> Result<Json, String> {
    hold(project, args, 1.0)
}

/// Plays backward while U is held.
pub(super) fn scrub_backwards(project: &mut Project, args: &Json) -> Result<Json, String> {
    hold(project, args, -1.0)
}

/// While `held`, plays at `rate` from the cursor; release stops it.
fn hold(project: &mut Project, args: &Json, rate: f64) -> Result<Json, String> {
    let transport = project.transport;
    if checked(args, "held") && !transport.playing() {
        project.play_span((project.selection.start, project.end()), rate, false);
    } else if !checked(args, "held") && transport.state == State::Playing && transport.rate == rate
    {
        project.stop();
    }
    Ok(Json::Null)
}

/// Transport > Scrubbing menu.
pub fn scrubbing_menu(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    let mode = following(ui);
    for name in ["Scrub", "Seek"] {
        if ui::check_item(ui, &translate(name), mode == Some(name), None).clicked() {
            let next = (mode != Some(name)).then_some(name);
            ui.data_mut(|data| data.insert_temp(mode_id(), next));
            requests.extend(next.is_none().then_some(("transport.stop", Json::Null)));
        }
    }
    if ui::check_item(ui, &t("Scrub Ruler"), project.view.scrub_ruler, None).clicked() {
        requests.push(("transport.scrub-ruler", Json::Null));
    }
}

fn mode_id() -> Id {
    Id::unique("scrubbing")
}

/// Active mode: Scrub or Seek.
fn following(ui: &Ui) -> Option<&'static str> {
    ui.data(|data| data.get_temp::<Option<&'static str>>(mode_id()))
        .flatten()
}

/// Scrub ruler (timeline `left` px in): click toggles scrubbing, drag seeks.
pub fn scrub_ruler_strip(ui: &mut Ui, project: &Project, left: f32) -> Option<Request> {
    let strip = |ui: &mut Ui| {
        let rect = ui.max_rect();
        let ruler = sensing_region(ui, rect, &t("Scrub ruler"), Sense::click_and_drag());
        let input = ruler.response();
        let x = rect.left() + left + project.view.x(project.transport.position) as f32;
        let color = ui.visuals().error_fg_color;
        ui.painter().vline(x, rect.y_range(), (2.0, color));
        (input.clicked(), input.dragged(), input.drag_stopped())
    };
    let panel = Panel::top("scrub ruler").exact_size(16.0);
    let shown = project.view.scrub_ruler.then(|| panel.show(ui, strip));
    let (clicked, dragged, stopped) = shown.map(|shown| shown.inner).unwrap_or_default();
    if clicked {
        let next = following(ui).is_none().then_some("Scrub");
        ui.data_mut(|data| data.insert_temp(mode_id(), next));
        if next.is_none() {
            return Some(("transport.stop", Json::Null));
        }
    }
    if stopped {
        return Some(("transport.stop", Json::Null));
    }
    let moved = ui.input(|input| input.pointer.delta() != Vec2::ZERO);
    let pointer = ui.input(|input| input.pointer.hover_pos());
    let pointer = pointer.filter(|_| moved && (dragged || following(ui).is_some()))?;
    let x = f64::from(pointer.x - ui.max_rect().left() - left);
    let time = project.view.time(x);
    let args = Json::object([("time", Json::Number(time.max(0.0)))]);
    Some(("transport.scrub-to", args))
}

/// I/U press and release requests, unless typing.
fn scrub_keys(ui: &Ui, requests: &mut Vec<Request>) {
    if ui.ctx().text_edit_focused() {
        return;
    }
    let held = |event: &Event| match event {
        Event::Key {
            key,
            pressed,
            repeat: false,
            modifiers,
            ..
        } if modifiers.is_none() => Some((*key, *pressed)),
        _ => None,
    };
    let presses: Vec<_> = ui.input(|input| input.events.iter().filter_map(held).collect());
    for (key, pressed) in presses {
        if let Some((_, command)) = HELD_KEYS.iter().find(|(held, _)| *held == key) {
            requests.push((command, Json::object([("held", Json::Bool(pressed))])));
        }
    }
}

/// Plays around the selection, skipping it (no cut).
pub(super) fn play_cut_preview(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.stop();
    let (start, end) = (project.selection.start, project.selection.end);
    let preferences = &project.preferences;
    let from = (start - preferences.number("cutPreviewBefore")).max(0.0);
    let to = (end + preferences.number("cutPreviewAfter")).min(project.end());
    if from < to {
        project.play_span((from, to), 1.0, false);
        project.transport.skip = Some((start, end));
    }
    Ok(Json::Null)
}

/// Seeks a Short (`long`: Long) period ahead while playing.
pub(super) fn seek_forward(project: &mut Project, args: &Json) -> Result<Json, String> {
    seek(project, args, 1.0)
}

/// Like seek_forward, but back.
pub(super) fn seek_back(project: &mut Project, args: &Json) -> Result<Json, String> {
    seek(project, args, -1.0)
}

fn seek(project: &mut Project, args: &Json, direction: f64) -> Result<Json, String> {
    let period = project.preferences.seek_period(checked(args, "long"));
    let transport = &mut project.transport;
    if transport.state == State::Playing {
        let to = transport.position + direction * period;
        transport.position = to.clamp(0.0, transport.end);
    }
    Ok(Json::Null)
}

/// Transport keys: Shift+T, held I/U, Left/Right seeks while playing.
pub fn transport_keys(ui: &Ui, project: &Project, requests: &mut Vec<Request>) {
    super::timer_dialog::timer_key(ui, project);
    scrub_keys(ui, requests);
    let focused = ui.memory(|memory| memory.focused());
    let focused = focused.and_then(|id| ui.ctx().read_response(id));
    let kept = focused.is_some_and(|response| response.sense.senses_drag());
    if project.transport.state != State::Playing || kept || ui.ctx().text_edit_focused() {
        return;
    }
    let commands = [
        (Key::ArrowLeft, "transport.seek-back"),
        (Key::ArrowRight, "transport.seek-forward"),
    ];
    // Shift first: plain keys also match with Shift held.
    let shifts = [(Modifiers::SHIFT, true), (Modifiers::NONE, false)];
    let keys = shifts.map(|shift| commands.map(|key| (shift, key)));
    for &((modifiers, long), (key, command)) in keys.as_flattened() {
        if ui.input_mut(|input| input.consume_key(modifiers, key)) {
            requests.push((command, Json::object([("long", Json::Bool(long))])));
        }
    }
}
