//! Each clip's audio drawn as a waveform against its track's vertical scale (audio.waveform).
//! Also Draw tool (audio.draw), scale menu, Show Clipping/RMS (audio.waveform-views).

mod paint;
#[cfg(test)]
mod tests;

use crate::model::project::{Clip, Project, Track, View};
use crate::model::scale::{FULL_SCALE, KINDS, Scale};
use crate::model::session::{Command, Request};
use crate::shared::json::{Json, set, switched};
use crate::shared::text::translate;
use eframe::egui::{Popup, Response, Ui};

use openware_native::ui;
pub use paint::{DRAW_COMMANDS, draw_pointer, titled, track_shapes};

/// The lowest and highest sample drawn in one pixel column, or None where no clip is.
pub type Column = Option<(f32, f32)>;

pub const COMMANDS: [Command; 1] = [Command::new("track.waveform", track_waveform)];

/// What the waveform of the track at the `track` index draws across the visible time.
fn track_waveform(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = args.get("track").and_then(Json::as_index);
    let track = index.and_then(|index| project.tracks.get(index));
    let track = track.ok_or("There is no such track.")?;
    let channels = columns(track, &project.view);
    let drawn = |columns: &Vec<Column>| columns.iter().map(column_state).collect::<Json>();
    let shown = project.view.show_clipping;
    let clipped = |columns: &Vec<Column>| {
        let marked = |column: &Column| Json::Bool(shown && clipped(*column));
        columns.iter().map(marked).collect::<Json>()
    };
    Ok(Json::object([
        ("channels", channels.iter().map(drawn).collect()),
        ("clipped", channels.iter().map(clipped).collect()),
    ]))
}

fn column_state(column: &Column) -> Json {
    let pair = |(low, high): (f32, f32)| [low, high].map(|end| Json::Number(end.into()));
    column.map_or(Json::Null, |extent| Json::Array(pair(extent).to_vec()))
}

/// Whether a column hits full scale, for Show Clipping.
pub fn clipped(column: Column) -> bool {
    column.is_some_and(|(low, high)| low <= -FULL_SCALE || high >= FULL_SCALE)
}

/// For each channel, left first, the lowest and highest sample in each pixel column of the view.
pub fn columns(track: &Track, view: &View) -> Vec<Vec<Column>> {
    per_column(track, view, column)
}

/// Like `columns`, but each column's RMS level.
pub fn rms_columns(track: &Track, view: &View) -> Vec<Vec<f32>> {
    per_column(track, view, rms)
}

/// `summary` of each pixel column, per channel.
fn per_column<T>(track: &Track, view: &View, summary: Summary<T>) -> Vec<Vec<T>> {
    let count = view.width.round().max(1.0) as usize;
    let step = (view.end - view.start) / count as f64;
    let channel = |channel: usize| {
        let at = |x: usize| view.start + x as f64 * step;
        (0..count)
            .map(|x| summary(pieces(track, channel, at(x), at(x) + step)))
            .collect()
    };
    (0..track.channels).map(channel).collect()
}

/// Reduces a column's slices to one value.
type Summary<T> = fn(Vec<&[f32]>) -> T;

/// Track samples on `channel` from `from` to `to` s, a slice per clip.
fn pieces(track: &Track, channel: usize, from: f64, to: f64) -> Vec<&[f32]> {
    let rate = track.rate();
    let span = |clip: &Clip| {
        let first = ((from - clip.start) * rate).floor().max(0.0) as usize;
        let last = ((to - clip.start) * rate).ceil() as usize;
        (to > clip.start && from < clip.end(rate)).then_some((first, last))
    };
    let part = |clip| Some((clip, span(clip)?));
    let clips = track.clips.iter().filter_map(part);
    let parts = clips.filter_map(|(clip, (first, last))| {
        let samples = clip.channels.get(channel)?;
        samples.get(first..last.min(samples.len()).max(first + 1))
    });
    parts.collect()
}

/// Lowest and highest sample.
fn column(pieces: Vec<&[f32]>) -> Column {
    let widest = |(low, high): (f32, f32), (l, h): (f32, f32)| (low.min(l), high.max(h));
    pieces.into_iter().filter_map(extent).reduce(widest)
}

/// RMS level of the samples, 0 if none.
fn rms(pieces: Vec<&[f32]>) -> f32 {
    let samples = pieces.into_iter().flatten();
    let (sum, count) = samples.fold((0.0, 0), |(sum, count), x| (sum + x * x, count + 1));
    if count == 0 {
        0.0
    } else {
        (sum / count as f32).sqrt()
    }
}

fn extent(samples: &[f32]) -> Option<(f32, f32)> {
    let first = *samples.first()?;
    let widen = |(low, high): (f32, f32), &sample: &f32| (low.min(sample), high.max(sample));
    Some(samples.iter().fold((first, first), widen))
}

pub const SCALE_COMMANDS: [Command; 7] = [
    Command::new("track.scale-type", scale_type),
    Command::new("track.scale-zoom-in", |project, args| {
        rescale(project, args, |scale| scale.zoomed(0.5))
    }),
    Command::new("track.scale-zoom-out", |project, args| {
        rescale(project, args, |scale| scale.zoomed(2.0))
    }),
    Command::new("track.scale-reset", |project, args| {
        rescale(project, args, |scale| Scale::full(scale.kind))
    }),
    Command::new("track.scale-half-wave", |project, args| {
        rescale(project, args, Scale::half_wave)
    }),
    Command::new("view.show-clipping", |project, args| {
        show(project, args, |view| &mut view.show_clipping)
    }),
    Command::new("view.show-rms", |project, args| {
        show(project, args, |view| &mut view.show_rms)
    }),
];

/// Scale menu items after the kinds.
const ZOOMS: [(&str, &str); 4] = [
    ("Zoom In", "track.scale-zoom-in"),
    ("Zoom Out", "track.scale-zoom-out"),
    ("Reset Zoom", "track.scale-reset"),
    ("Half Wave", "track.scale-half-wave"),
];

const SHOWN: [(&str, &str); 2] = [
    ("Show Clipping in Waveform", "view.show-clipping"),
    ("Show RMS in Waveform", "view.show-rms"),
];

/// Sets a track's scale kind at full range.
fn scale_type(project: &mut Project, args: &Json) -> Result<Json, String> {
    let named = args.get("type").and_then(Json::as_str);
    let kind = KINDS.iter().find(|(kind, _)| Some(*kind) == named);
    let kind = kind.ok_or("There is no such scale type.")?.0;
    rescale(project, args, |_| Scale::full(kind))
}

fn rescale(
    project: &mut Project,
    args: &Json,
    change: impl FnOnce(Scale) -> Scale,
) -> Result<Json, String> {
    let index = project.chosen_track(args)?;
    let track = &mut project.tracks[index];
    track.scale = change(track.scale);
    Ok(Json::Null)
}

/// Sets or flips a view flag.
fn show(
    project: &mut Project,
    args: &Json,
    switch: fn(&mut View) -> &mut bool,
) -> Result<Json, String> {
    let shown = switch(&mut project.view);
    *shown = switched(args, *shown);
    Ok(Json::Null)
}

/// View menu SHOWN items.
pub fn view_items(ui: &mut Ui, view: &View, requests: &mut Vec<Request>) {
    for ((name, command), on) in SHOWN.into_iter().zip([view.show_clipping, view.show_rms]) {
        if ui::check_item(ui, &translate(name), on, None).clicked() {
            requests.push((command, Json::Null));
        }
    }
}

/// Scale click: Zoom In, Shift: Zoom Out, right-click: menu.
pub fn scale_requests(response: &Response, scale: Scale, index: usize) -> Option<Request> {
    let track = Json::object([("track", Json::Number(index as f64))]);
    let menu = Popup::context_menu(response).show(|ui| scale_menu(ui, scale, &track));
    let chosen = menu.and_then(|menu| menu.inner);
    let shift = response.ctx.input(|input| input.modifiers.shift);
    let zoom = ZOOMS[usize::from(shift)].1;
    chosen.or_else(|| response.clicked().then_some((zoom, track)))
}

/// Scale context menu; returns the choice.
fn scale_menu(ui: &mut Ui, scale: Scale, track: &Json) -> Option<Request> {
    let mut chosen = None;
    for (kind, name) in KINDS {
        if ui::radio_item(ui, &translate(name), scale.kind == kind).clicked() {
            let mut args = track.clone();
            set(&mut args, "type", kind.into());
            chosen = Some(("track.scale-type", args));
        }
    }
    ui.separator();
    for (name, command) in ZOOMS {
        if ui::menu_item(ui, &translate(name), None).clicked() {
            chosen = Some((command, track.clone()));
        }
    }
    chosen
}
