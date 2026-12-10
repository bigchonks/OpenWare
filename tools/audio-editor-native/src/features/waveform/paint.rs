//! Drawing one channel of a waveform.
//! Draw tool (audio.draw): redraws individual samples.

use super::{Column, clipped, columns, rms_columns};
use crate::model::project::{Clip, Project, Scale, Track, View};
use crate::model::session::{Command, Request};
use crate::shared::json::Json::{self, Bool, Number};
use crate::shared::part::row_at;
use eframe::egui::{Pos2, Rect, Response, Shape, Stroke, Ui, Vec2, pos2, remap};

/// The lines that draw a channel's columns across `rect`, one per pixel from its left edge, with
/// the vertical scale's bottom and top at the rectangle's bottom and top.
fn channel_shapes(rect: Rect, columns: &[Column], scale: Scale, stroke: Stroke) -> Vec<Shape> {
    let y = |value: f32| remap(scale.drawn(value), -1.0..=1.0, rect.bottom()..=rect.top());
    let line = |(x, column): (usize, &Column)| {
        let (low, high) = (*column)?;
        let (x, top) = (rect.left() + x as f32 + 0.5, y(high));
        Some(Shape::line_segment(
            [pos2(x, top), pos2(x, y(low).max(top + 1.0))],
            stroke,
        ))
    };
    columns.iter().enumerate().filter_map(line).collect()
}

/// Each channel row's lines for the track at `index` of `project`: `wave` columns, plus `rms`
/// RMS and `clip` clipping if shown. Zoomed in until samples lie apart, each sample is drawn
/// as Display samples in Preferences chooses.
pub fn track_shapes(
    rows: impl Iterator<Item = Rect>,
    project: &Project,
    index: usize,
    [wave, rms, clip]: [Stroke; 3],
) -> Vec<(Rect, Vec<Shape>)> {
    let (track, view) = (&project.tracks[index], &project.view);
    let scale = project.drawn_scale(track);
    let apart = view.width / (view.end - view.start) >= track.rate() * SAMPLES_APART;
    let stems = project.preferences.text("displaySamples") == "stem-plot";
    let levels = view.show_rms.then(|| rms_columns(track, view));
    let channel = |(at, (row, columns)): (usize, (Rect, Vec<Column>))| {
        let band = levels.as_ref().map(|levels| bands(&columns, &levels[at]));
        let marks = view.show_clipping.then(|| marks(&columns));
        let extra = [(band, rms), (marks, clip)].into_iter();
        let extra = extra.filter_map(|(drawn, stroke)| Some((drawn?, stroke)));
        let mut shapes = match apart {
            true => sample_shapes(row, (track, view), (at, scale), (wave, stems)),
            false => channel_shapes(row, &columns, scale, wave),
        };
        for (drawn, stroke) in extra {
            shapes.extend(channel_shapes(row, &drawn, scale, stroke));
        }
        (row, shapes)
    };
    rows.zip(columns(track, view))
        .enumerate()
        .map(channel)
        .collect()
}

/// Pixels per sample from which samples are drawn one by one.
const SAMPLES_APART: f64 = 3.0;

/// The shapes that draw each sample of `channel` in view across `rect` as a dot, with a stem
/// from zero to it when `stems`, or else with lines joining the dots of each clip.
fn sample_shapes(
    rect: Rect,
    (track, view): (&Track, &View),
    (channel, scale): (usize, Scale),
    (stroke, stems): (Stroke, bool),
) -> Vec<Shape> {
    let y = |value: f32| remap(scale.drawn(value), -1.0..=1.0, rect.bottom()..=rect.top());
    let mut shapes = Vec::new();
    for clip in &track.clips {
        let points = clip_points(clip, (track.rate(), view), channel, rect);
        let points: Vec<Pos2> = points.map(|(x, value)| pos2(x, y(value))).collect();
        let zero = y(0.0).clamp(rect.top(), rect.bottom());
        let stem = |point: &Pos2| Shape::line_segment([pos2(point.x, zero), *point], stroke);
        match stems {
            true => shapes.extend(points.iter().map(stem)),
            false => shapes.push(Shape::line(points.clone(), stroke)),
        }
        let dot = |point: Pos2| Shape::circle_filled(point, 2.0, stroke.color);
        shapes.extend(points.into_iter().map(dot));
    }
    shapes
}

/// Where across `rect` each sample of `clip`'s `channel` in view lies, at `rate` Hz, with its
/// value.
fn clip_points<'a>(
    clip: &'a Clip,
    (rate, view): (f64, &'a View),
    channel: usize,
    rect: Rect,
) -> impl Iterator<Item = (f32, f32)> + 'a {
    let samples = clip.channels.get(channel).map_or(&[][..], Vec::as_slice);
    let frame = |time: f64| ((time - clip.start) * rate).clamp(0.0, samples.len() as f64);
    let first = frame(view.start).floor() as usize;
    let last = (frame(view.end).ceil() as usize + 1).min(samples.len());
    let x = move |at: usize| rect.left() + view.x(clip.start + at as f64 / rate) as f32;
    (first..last.max(first)).map(move |at| (x(at), samples[at]))
}

/// Each column's RMS band, ± its level, within the column.
fn bands(columns: &[Column], levels: &[f32]) -> Vec<Column> {
    let band = |(column, level): (&Column, &f32)| {
        column.map(|(low, high)| ((-level).max(low), level.min(high)))
    };
    columns.iter().zip(levels).map(band).collect()
}

/// Columns reaching full scale.
fn marks(columns: &[Column]) -> Vec<Column> {
    let mark = |column: &Column| column.filter(|_| clipped(*column));
    columns.iter().map(mark).collect()
}

pub const DRAW_COMMANDS: [Command; 1] = [Command::new("track.draw", draw)];

const ZOOM_IN: &str = "To use Draw, zoom in further until you can see the individual samples.";

/// Min pixels per sample to draw.
const SAMPLES_SHOW: f64 = 0.5;

/// Alt smooths BRUSH samples each side toward means over ±KERNEL.
const BRUSH: usize = 5;
const KERNEL: usize = 3;

/// Smoothing share at the click, 0 at the brush edge.
const STRENGTH: f32 = 0.7;

/// Sets samples at `time` to `value` (envelope-corrected), or smooths them.
fn draw(project: &mut Project, args: &Json) -> Result<Json, String> {
    let number = |key| args.get(key).and_then(Json::as_f64);
    let time = number("time").ok_or("track.draw needs the time clicked.")?;
    let smooth = args.get("smooth") == Some(&Bool(true));
    let value = number("value").or(smooth.then_some(0.0));
    let value = value.ok_or("track.draw needs the value under the pointer.")? as f32;
    let (view, index) = (project.view, args.get("track").and_then(Json::as_index));
    let track = index.and_then(|index| project.tracks.get_mut(index));
    let track = track.filter(|track| track.labels.is_none());
    let track = track.ok_or("track.draw needs an audio track.")?;
    let rate = track.rate();
    if view.width / (view.end - view.start) < rate * SAMPLES_SHOW {
        return Err(ZOOM_IN.to_string());
    }
    let within = |clip: &&mut Clip| clip.start <= time && time < clip.end(rate);
    let clip = track.clips.iter_mut().find(within);
    let clip = clip.ok_or("There is no audio to draw on at that time.")?;
    let frame = (((time - clip.start) * rate).round() as usize).min(clip.frames() - 1);
    let level = clip.level(time - clip.start) as f32;
    let drawn = if level > 0.0 { value / level } else { value };
    for samples in &mut clip.channels {
        match smooth {
            true => smoothed(samples, frame),
            false => samples[frame] = drawn,
        }
    }
    project.join_step("Sample Edit", "Moved Samples".to_string());
    Ok(Json::Null)
}

fn smoothed(samples: &mut [f32], frame: usize) {
    let average = |at: usize| {
        let near = &samples[at.saturating_sub(KERNEL)..(at + KERNEL + 1).min(samples.len())];
        near.iter().sum::<f32>() / near.len() as f32
    };
    let brush = frame.saturating_sub(BRUSH)..(frame + BRUSH + 1).min(samples.len());
    let averages: Vec<(usize, f32)> = brush.map(|at| (at, average(at))).collect();
    for (at, average) in averages {
        let share = STRENGTH * (1.0 - at.abs_diff(frame) as f32 / BRUSH as f32);
        samples[at] += (average - samples[at]) * share;
    }
}

/// Dialog title for ZOOM_IN; None (an alert) otherwise.
pub fn titled(problem: &str) -> Option<&'static str> {
    (problem == ZOOM_IN).then_some("Draw Tool")
}

/// Draw request for a click or drag on `lanes`.
pub fn draw_pointer(ui: &Ui, lanes: &[(Rect, Response)], project: &Project) -> Option<Request> {
    let moved = |response: &Response| response.dragged() && response.drag_delta() != Vec2::ZERO;
    let acts = |(_, response): &(Rect, Response)| response.clicked() || moved(response);
    let index = lanes.iter().position(acts)?;
    let track = project
        .tracks
        .get(index)
        .filter(|track| track.labels.is_none())?;
    let (rect, response) = &lanes[index];
    let at = response.interact_pointer_pos()?;
    let row = row_at(*rect, track.channels, at.y);
    let scale = Some(track.scale).filter(|scale| scale.kind == Scale::default().kind);
    let scale = scale.unwrap_or_default();
    let value = remap(at.y, row.bottom()..=row.top(), scale.bottom..=scale.top);
    let time = project.view.time(f64::from(at.x - rect.left()));
    let smooth = ui.input(|input| input.modifiers.alt);
    let args = [
        ("track", Number(index as f64)),
        ("time", Number(time)),
        ("value", Number(value.into())),
        ("smooth", Bool(smooth)),
    ];
    Some(("track.draw", Json::object(args)))
}
