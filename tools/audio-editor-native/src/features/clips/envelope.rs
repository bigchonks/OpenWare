//! Clip envelopes, Envelope tool (audio.envelope).

use crate::model::project::{Clip, Project, Track, View};
use crate::model::session::{Command, Request};
use crate::shared::json::Json::{self, Number};
use crate::shared::part::row_at;
use eframe::egui::{Id, Pos2, Rect, Response, Shape, Stroke, Ui, pos2};
use std::iter::once;

pub const ENVELOPE_COMMANDS: [Command; 1] = [Command::new("clip.envelope-point", envelope_point)];

const REACH: f32 = 6.0;
/// Max level (1 = full).
const HIGHEST: f64 = 2.0;

/// Adds or moves (`point`) a point; off-clip removes.
fn envelope_point(project: &mut Project, args: &Json) -> Result<Json, String> {
    let (track, at) = super::moving::clip_at(project, args)?;
    let number = |key| args.get(key).and_then(Json::as_f64);
    let time = number("time").ok_or("clip.envelope-point needs the point's time.")?;
    let value = number("value").ok_or("clip.envelope-point needs the point's value.")?;
    let rate = project.tracks[track].rate();
    let clip = &mut project.tracks[track].clips[at];
    let offset = time - clip.start;
    let inside = (0.0..=clip.frames() as f64 / rate).contains(&offset);
    let points = &mut clip.envelope;
    match args.get("point").and_then(Json::as_index) {
        Some(point) if point < points.len() => drop(points.remove(point)),
        Some(point) => return Err(format!("The clip's envelope has no point {point}.")),
        None if !inside => return Err("The point's time lies outside the clip.".into()),
        None => {}
    }
    if inside {
        let index = points.partition_point(|(at, _)| *at <= offset);
        points.insert(index, (offset, value.clamp(0.0, HIGHEST)));
    }
    project.push_step("Envelope", "Adjusted envelope".into());
    Ok(Json::Null)
}

/// Pressed clip, point in reach.
#[derive(Clone, Copy)]
struct Grab {
    track: usize,
    clip: usize,
    point: Option<usize>,
}

/// Time, level (1 at edges, 0 at centre), row half height.
fn reading(view: &View, rect: Rect, channels: usize, at: Pos2) -> (f64, f64, f32) {
    let row = row_at(rect, channels, at.y);
    let half = row.height() / 2.0;
    let level = ((at.y - row.center().y).abs() / half).min(1.0);
    let time = view.time(f64::from(at.x - rect.left())).max(0.0);
    (time, f64::from(level), half)
}

/// Without `anywhere`, only near the line or a point.
fn grab(project: &Project, (track, rect): (usize, Rect), at: Pos2, anywhere: bool) -> Option<Grab> {
    let audio = project.tracks.get(track).filter(|x| x.labels.is_none())?;
    let (time, value, half) = reading(&project.view, rect, audio.channels, at);
    let rate = audio.rate();
    let within = |clip: &Clip| clip.start <= time && time <= clip.end(rate);
    let clip = audio.clips.iter().position(within)?;
    let found = &audio.clips[clip];
    let apart = |level: f64| ((level - value) as f32 * half).abs() <= REACH;
    let x = |offset: f64| rect.left() + project.view.x(found.start + offset) as f32;
    let near = |&(offset, level): &(f64, f64)| (x(offset) - at.x).abs() <= REACH && apart(level);
    let point = found.envelope.iter().position(near);
    let on_line = apart(found.level(time - found.start));
    (anywhere || on_line || point.is_some()).then_some(Grab { track, clip, point })
}

impl Grab {
    /// Places the grabbed or a new point at `to`.
    fn request(self, project: &Project, rect: Rect, to: Pos2) -> Request {
        let channels = project.tracks[self.track].channels;
        let (time, value, _) = reading(&project.view, rect, channels, to);
        let index = |index: usize| Number(index as f64);
        let args = [("track", index(self.track)), ("clip", index(self.clip))];
        let more = [("time", Number(time)), ("value", Number(value))];
        let point = self.point.map(|point| ("point", index(point)));
        let args = args.into_iter().chain(more).chain(point);
        ("clip.envelope-point", Json::object(args))
    }
}

/// Moves the pressed point (off-clip removes) or adds one.
pub fn envelope_drag(
    ui: &Ui,
    lanes: &[(Rect, Response)],
    project: &Project,
    anywhere: bool,
) -> Option<Option<Request>> {
    let acts = |(_, response): &(Rect, Response)| {
        response.clicked() || response.dragged() || response.drag_stopped()
    };
    let track = lanes.iter().position(acts)?;
    let (rect, response) = &lanes[track];
    let id = Id::unique("envelope grab");
    if response.drag_started() || response.clicked() {
        let origin = ui.input(|input| input.pointer.press_origin());
        let origin = origin.or(response.interact_pointer_pos());
        let grabbed = origin.and_then(|at| grab(project, (track, *rect), at, anywhere));
        ui.data_mut(|data| data.insert_temp(id, grabbed));
    }
    let grabbed = ui
        .data(|data| data.get_temp::<Option<Grab>>(id))
        .flatten()?;
    let to = ui.input(|input| input.pointer.latest_pos())?;
    if !(response.clicked() || response.drag_stopped()) {
        ui.painter()
            .circle_filled(to, 3.0, ui.visuals().selection.bg_fill);
        return Some(None);
    }
    ui.data_mut(|data| data.remove::<Option<Grab>>(id));
    Some(Some(grabbed.request(project, *rect, to)))
}

/// A line per channel row, a dot per point.
pub fn envelope_shapes(rect: Rect, track: &Track, view: &View, stroke: Stroke) -> Vec<Shape> {
    let height = rect.height() / track.channels.max(1) as f32;
    let centres = (0..track.channels).map(|row| rect.top() + (row as f32 + 0.5) * height);
    let sides = centres.flat_map(|centre| [height, -height].map(|side| (centre, side / 2.0)));
    let sides: Vec<_> = sides.collect();
    let rate = track.rate();
    let clip_shapes = |clip: &Clip| {
        let length = clip.frames() as f64 / rate;
        let inside = clip.envelope.iter().map(|(at, _)| *at);
        let times: Vec<f64> = once(0.0).chain(inside).chain(once(length)).collect();
        let x = |time: f64| rect.left() + view.x(clip.start + time) as f32;
        let side = |&(centre, half): &(f32, f32)| {
            let at = |time: &f64| pos2(x(*time), centre - clip.level(*time) as f32 * half);
            let dot = |time| Shape::circle_stroke(at(time), 3.0, stroke);
            let mut shapes: Vec<Shape> = times[1..times.len() - 1].iter().map(dot).collect();
            shapes.push(Shape::line(times.iter().map(at).collect(), stroke));
            shapes
        };
        sides.iter().flat_map(side).collect::<Vec<_>>()
    };
    track.clips.iter().flat_map(clip_shapes).collect()
}
