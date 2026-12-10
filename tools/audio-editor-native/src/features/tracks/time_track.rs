//! Time tracks (audio.time-track): the one time track, whose speed points playback and export
//! follow, drawn on a 50 % to 200 % scale where a click or drag with any tool puts a point.

use super::target;
use crate::model::{clip::level, project::Project, project::Track, session::Request};
use crate::shared::{drag::drag_points, json::Json, json::Json::Number, part::sensing_region};
use eframe::egui::{Align2, FontId, Rect, Response, Sense, Shape, Stroke, Ui, pos2, vec2};
use openware_native::text::t;

/// The speeds at the bottom and top of a time track, in percent.
const RANGE: (f64, f64) = (50.0, 200.0);

/// Adds a time track named Time Track at the end, unless the project has one.
pub(super) fn add_time(project: &mut Project, _: &Json) -> Result<Json, String> {
    if project.tracks.iter().any(|track| track.speed.is_some()) {
        return Err("The project already has a time track.".into());
    }
    let mut track = Track::empty("Time Track", project.rate, 1);
    (track.speed, track.height) = (Some(Vec::new()), 100.0);
    project.add_track(track);
    project.push_step("New Track", "Created new time track".into());
    Ok(Json::Null)
}

/// Puts a point at `time` with `speed` in percent on time track `track`, moving point `point`.
pub(super) fn speed_point(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = target(project, args)?;
    let number = |key| args.get(key).and_then(Json::as_f64);
    let time = number("time").ok_or("track.speed-point needs the point's time.")?;
    let speed = number("speed").ok_or("track.speed-point needs the speed there.")?;
    let points = project.tracks[index].speed.as_mut();
    let points = points.ok_or("That track is not a time track.")?;
    if let Some(point) = args.get("point").and_then(Json::as_index) {
        (point < points.len())
            .then(|| points.remove(point))
            .ok_or("There is no such point.")?;
    }
    let at = points.partition_point(|(other, _)| *other <= time);
    points.insert(at, (time.max(0.0), speed.clamp(RANGE.0, RANGE.1)));
    project.push_step("Time Track", "Adjusted speed".into());
    Ok(Json::Null)
}

/// Time track `index`'s speed line along `rect`, its scale's ends in `scale`; the lane's response.
pub fn time_lane(
    ui: &mut Ui,
    [scale, rect]: [Rect; 2],
    project: &Project,
    index: usize,
) -> (Rect, Response) {
    let lane = sensing_region(ui, rect, &t("Speed"), Sense::CLICK | Sense::DRAG);
    let (painter, visuals) = (ui.painter_at(rect.union(scale)), ui.visuals());
    let stroke = Stroke::new(1.5, visuals.selection.bg_fill);
    let points = project.tracks[index].speed.as_deref().unwrap_or_default();
    let share = |speed| ((speed - RANGE.0) / (RANGE.1 - RANGE.0)) as f32;
    let at = |time| {
        let y = rect.bottom() - share(level(points, time, 100.0)) * rect.height();
        pos2(rect.left() + project.view.x(time) as f32, y)
    };
    let times = (0..=rect.width() as usize).map(|x| project.view.time(x as f64));
    painter.add(Shape::line(times.map(at).collect(), stroke));
    for (time, _) in points {
        painter.circle_stroke(at(*time), 3.0, stroke);
    }
    let ends = [
        (scale.right_top(), Align2::RIGHT_TOP, "200%"),
        (scale.right_bottom(), Align2::RIGHT_BOTTOM, "50%"),
    ];
    let (font, muted) = (FontId::default(), visuals.weak_text_color());
    for (corner, align, text) in ends {
        painter.text(corner - vec2(4.0, 0.0), align, text, font.clone(), muted);
    }
    (rect, lane.response())
}

/// Ending a click or drag on the time track's lane moves the point it began on, else adds one.
pub fn speed_drag(
    ui: &Ui,
    lanes: &[(Rect, Response)],
    project: &Project,
) -> Option<Option<Request>> {
    let index = (project.tracks.iter()).position(|track| track.speed.is_some())?;
    let (rect, response) = lanes.get(index)?;
    let click = response.clicked().then(|| response.interact_pointer_pos());
    let dragged = || drag_points(ui, response, response.id);
    let (from, to) = click.flatten().map(|at| (at, at)).or_else(dragged)?;
    if !response.clicked() && !response.drag_stopped() {
        return Some(None);
    }
    let (view, points) = (&project.view, project.tracks[index].speed.as_deref());
    let near = |(time, _): &(f64, f64)| (rect.left() + view.x(*time) as f32 - from.x).abs() <= 6.0;
    let point = points.unwrap_or_default().iter().position(near);
    let share = f64::from((rect.bottom() - to.y) / rect.height()).clamp(0.0, 1.0);
    let time = view.time(f64::from(to.x - rect.left())).max(0.0);
    let args = [
        ("track", index as f64),
        ("time", time),
        ("speed", RANGE.0 + share * (RANGE.1 - RANGE.0)),
    ];
    let args = args.map(|(key, value)| (key, Number(value))).into_iter();
    let point = point.map(|point| ("point", Number(point as f64)));
    Some(Some(("track.speed-point", Json::object(args.chain(point)))))
}
