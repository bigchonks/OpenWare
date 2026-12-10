//! The Timeline ruler above the track area, lined up with every track, where dragging sets the loop
//! region and the Timeline Options menu opens.

use super::pen::Pen;
use super::transport_menu::LOOPING;
use crate::model::project::{Project, View};
use crate::model::session::Request;
use crate::shared::text::translate;
use crate::shared::{json::Json, part::sensing_region};
use eframe::egui::{
    Align, Align2, Frame, Layout, Panel, Popup, Rect, Response, Sense, Ui, Vec2, pos2,
};
use openware_native::text::{t, t_with};
use openware_native::{icons, ui};

/// The names the Timeline Options menu gives Transport > Looping's first three items.
const OPTIONS: [&str; 3] = ["Enable Looping", "Clear Loop", "Set Loop To Selection"];

/// The colour behind the ruler.
const RULER_FILL: &str = "surface";

/// The Timeline ruler of `project`, named after the times at the left and right edges of the track
/// area, whose timeline starts `left` pixels from its left edge, as the tracks' timelines do, with
/// the loop region as a band; then the command a drag along it or its Timeline Options menu asks
/// for.
pub(super) fn show(ui: &mut Ui, project: &Project, left: f32) -> Option<Request> {
    let frame = Frame::new().fill(ui::color(ui, RULER_FILL));
    let shown = Panel::top("timeline")
        .frame(frame)
        .exact_size(26.0)
        .show(ui, |ui| {
            let (rect, view) = (ui.max_rect(), &project.view);
            let name = ruler_name(view);
            let mut ruler = sensing_region(ui, rect, &name, Sense::click_and_drag());
            let timeline = rect.with_min_x(rect.left() + left);
            let pen = Pen::new(&ruler);
            loop_band(&pen.clipped(timeline), timeline, project);
            for (time, label) in ticks(project) {
                let x = timeline.left() + view.x(time) as f32;
                let bottom = rect.bottom();
                pen.line([pos2(x, bottom - 6.0), pos2(x, bottom)], "border-strong");
                let at = pos2(x + 3.0, rect.top() + 3.0);
                pen.text(at, Align2::LEFT_TOP, &label, "text-muted");
            }
            let response = ruler.response();
            let looping = project.transport.looping;
            let mut chosen = None;
            let row = Layout::left_to_right(Align::Center);
            ruler.with_layout(row, |ui| {
                ui::icon_menu(ui, icons::CHEVRON_DOWN, &t("Timeline Options"), |ui| {
                    chosen = options(ui, looping);
                });
            });
            let context = Popup::context_menu(&response).show(|ui| options(ui, looping));
            let chosen = chosen.or(context.and_then(|shown| shown.inner));
            let chosen = chosen.map(|command| (command, Json::Null));
            loop_drag(&response, timeline, view).or(chosen)
        });
    shown.inner
}

/// The ruler's name: the times at the left and right edges of the track area.
fn ruler_name(view: &View) -> String {
    let [start, end] = [view.start, view.end].map(|time| format!("{time:.3}"));
    t_with(
        "Timeline, {start} to {end} s",
        &[("start", &start), ("end", &end)],
    )
}

/// The loop region as a band across `timeline`, in accent-subtle while looping is on.
fn loop_band(pen: &Pen, timeline: Rect, project: &Project) {
    let transport = &project.transport;
    let Some((start, end)) = transport.loop_region else {
        return;
    };
    let x = |time: f64| timeline.left() + project.view.x(time) as f32;
    let token = if transport.looping {
        "accent-subtle"
    } else {
        "border"
    };
    pen.fill(timeline.with_min_x(x(start)).with_max_x(x(end)), token);
}

/// The loop region a drag along `timeline` asks for, from where it started to the pointer.
fn loop_drag(response: &Response, timeline: Rect, view: &View) -> Option<Request> {
    let moved = response.dragged() && response.drag_delta() != Vec2::ZERO;
    let origin = response.ctx.input(|input| input.pointer.press_origin());
    let origin = origin.filter(|origin| moved && origin.x >= timeline.left())?;
    let at = response.interact_pointer_pos()?;
    let time = |x: f32| Json::Number(view.time(f64::from(x - timeline.left())).max(0.0));
    let args = Json::object([("start", time(origin.x)), ("end", time(at.x))]);
    Some(("transport.loop-region", args))
}

/// The Timeline Options menu: Enable Looping, checked while `looping`, Clear Loop and Set Loop To
/// Selection; then the command of the item chosen.
fn options(ui: &mut Ui, looping: bool) -> Option<&'static str> {
    let mut chosen = None;
    for (index, (name, item)) in OPTIONS.into_iter().zip(&LOOPING).enumerate() {
        let keys = item.keys.as_ref();
        let name = translate(name);
        let response = match index {
            0 => ui::check_item(ui, &name, looping, keys),
            _ => ui::menu_item(ui, &name, keys),
        };
        if response.clicked() {
            chosen = Some(item.command);
        }
    }
    chosen
}

/// The Timeline's ticks with their labels, every 1, 2 or 5 times a power of ten seconds, at
/// least 80 pixels apart.
/// Or bars and beats, if shown.
fn ticks(project: &Project) -> Vec<(f64, String)> {
    let view = &project.view;
    let least = (view.end - view.start) / view.width * 80.0;
    if project.grid.timeline == "beats" {
        return project.grid.beat_ticks((view.start, view.end), least);
    }
    let power = 10f64.powf(least.log10().floor());
    let steps = [1.0, 2.0, 5.0, 10.0].map(|multiple| multiple * power);
    let step = steps.into_iter().find(|step| *step >= least);
    let step = step.unwrap_or(1.0).max(1e-6);
    let decimals = (-step.log10().floor()).max(0.0) as usize;
    let first = (view.start / step).ceil();
    let times = (0..200).map(|tick| (first + f64::from(tick)) * step);
    let label = |time: f64| (time, format!("{time:.decimals$}"));
    times
        .take_while(|time| *time <= view.end)
        .map(label)
        .collect()
}
