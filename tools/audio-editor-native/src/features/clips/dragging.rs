//! Dragging a clip by its title bar to move it in time or onto another track, and by the upper
//! part of an edge to trim it or, with Alt, stretch it, with an outline showing where it goes.
//! A Ctrl-drag on a waveform moves all its track's clips, as the Multi-Tool does.

use crate::model::project::{Clip, Project, View};
use crate::model::{field::set, session::Request};
use crate::shared::{drag::drag_points, json::Json};
use eframe::egui::{CursorIcon, Id, Modifiers, Pos2, Rect, Response, Sense, Stroke, StrokeKind};
use eframe::egui::{Ui, pos2};

/// How far either side of a clip's edge a drag trims or stretches it, in pixels.
const EDGE: f32 = 5.0;

/// The part of a clip a drag starts on.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Handle {
    Title,
    Start,
    End,
}

/// Where the clips lie in the track area.
struct Lanes<'a> {
    /// The rect of each track's audio along the timeline with its clips' title bars, top first.
    rects: &'a [Rect],
    view: &'a View,
    /// The height of a clip's title bar.
    title: f32,
}

/// The commands drags on the clips ask for, given the rect of each track's audio along the
/// timeline with its clips' title bars, top first, and the title bars' height.
pub fn clip_drags(ui: &mut Ui, project: &Project, rects: &[Rect], title: f32) -> Vec<Request> {
    let view = &project.view;
    let lanes = Lanes { rects, view, title };
    let mut requests = Vec::new();
    for (index, (rect, track)) in rects.iter().zip(&project.tracks).enumerate() {
        for (at, clip) in track.clips.iter().enumerate() {
            let span = clip_span(*rect, view, clip, track.rate());
            let handles = [Handle::Title, Handle::Start, Handle::End].into_iter();
            requests.extend(handles.filter_map(|handle| lanes.drag(ui, [index, at], span, handle)));
        }
    }
    requests
}

/// A Ctrl-drag in `lanes` moving a track's clips: the move once it ends, else None.
pub fn track_shift(
    ui: &Ui,
    lanes: &[(Rect, Response)],
    project: &Project,
) -> Option<Option<Request>> {
    let ctrl = ui.input(|input| input.modifiers.command);
    let dragged = |(_, response): &(Rect, Response)| response.dragged() || response.drag_stopped();
    let track = lanes.iter().position(dragged).filter(|_| ctrl)?;
    project
        .tracks
        .get(track)
        .filter(|track| !track.clips.is_empty())?;
    let response = &lanes[track].1;
    let (from, to) = drag_points(ui, response, Id::unique("track shift"))?;
    let view = &project.view;
    let by = f64::from(to.x - from.x) / view.width * (view.end - view.start);
    let index = Json::Number(track as f64);
    let args = [("track", index), ("clip", Json::Number(0.0))];
    let args = args
        .into_iter()
        .chain([("by", Json::Number(by)), ("all", Json::Bool(true))]);
    Some(
        response
            .drag_stopped()
            .then(|| ("clip.move", Json::object(args))),
    )
}

/// The rect a clip spans along its track's `rect` in `view`, past the track's ends when the clip
/// is.
fn clip_span(rect: Rect, view: &View, clip: &Clip, rate: f64) -> Rect {
    let [from, to] = [clip.start, clip.end(rate)].map(|time| rect.left() + view.x(time) as f32);
    rect.with_min_x(from).with_max_x(to)
}

impl Lanes<'_> {
    /// Where on the clip `span` covers a drag starts for `handle`: the part of its title bar in
    /// view left of its buttons, which begin at `buttons` once the bar is drawn and else leave
    /// room for its Clip menu button, or the upper half of an edge; nothing outside the track's
    /// `lane`.
    fn handle_rect(
        &self,
        (span, buttons): (Rect, Option<f32>),
        lane: Rect,
        handle: Handle,
    ) -> Option<Rect> {
        let upper = span.with_max_y(span.center().y);
        let edge = |x: f32| upper.with_min_x(x - EDGE).with_max_x(x + EDGE);
        let shown = span.intersect(lane);
        let rect = match handle {
            Handle::Title => {
                let buttons = buttons.unwrap_or(shown.right() - self.title);
                let bar = shown.with_max_y(shown.top() + self.title);
                bar.with_max_x(buttons.min(shown.right()))
            }
            Handle::Start => edge(span.left()),
            Handle::End => edge(span.right()),
        };
        let rect = rect.intersect(lane);
        rect.is_positive().then_some(rect)
    }

    /// The command a drag on `handle` of the clip `clip` names asks for once it ends; while it
    /// lasts, the outline of where it takes the clip.
    fn drag(&self, ui: &mut Ui, clip: [usize; 2], span: Rect, handle: Handle) -> Option<Request> {
        let buttons = super::title::buttons_left(ui.ctx(), clip);
        let rect = self.handle_rect((span, buttons), *self.rects.get(clip[0])?, handle)?;
        let id = Id::unique(("clip drag", clip, handle as u8));
        let response = ui.interact(rect, id, Sense::DRAG);
        if response.hovered() || response.dragged() {
            ui.ctx().set_cursor_icon(cursor(handle, response.dragged()));
        }
        let points = drag_points(ui, &response, id)?;
        if response.dragged() {
            self.outline(ui, (clip[0], span, handle), points);
        }
        let modifiers = ui.input(|input| input.modifiers);
        let stopped = response.drag_stopped();
        stopped.then(|| self.request((clip, handle), points, modifiers))?
    }

    /// The index of the track whose rect holds the height `y`, if one does.
    fn track_at(&self, y: f32) -> Option<usize> {
        let holds = |rect: &Rect| rect.top() <= y && y < rect.bottom();
        self.rects.iter().position(holds)
    }

    /// Shows where a drag from `from` to `to` takes the clip spanning `span` on the track at
    /// `track`: moved with the pointer, onto the track under it, or the line its edge moves to.
    fn outline(
        &self,
        ui: &Ui,
        (track, span, handle): (usize, Rect, Handle),
        (from, to): (Pos2, Pos2),
    ) {
        let onto = self.track_at(to.y).unwrap_or(track);
        let delta = pos2(to.x, self.rects[onto].top()) - pos2(from.x, self.rects[track].top());
        let stroke = Stroke::new(2.0, ui.visuals().selection.bg_fill);
        let line = |x: f32| {
            [
                pos2(x + delta.x, span.top()),
                pos2(x + delta.x, span.bottom()),
            ]
        };
        let painter = ui.painter();
        let x = match handle {
            Handle::Title => {
                painter.rect_stroke(span.translate(delta), 0.0, stroke, StrokeKind::Inside);
                return;
            }
            Handle::Start => span.left(),
            Handle::End => span.right(),
        };
        painter.line_segment(line(x), stroke);
    }

    /// The command a drag from `from` to `to` on `handle` of the clip `clip` names asks for; None
    /// for a drag that goes nowhere.
    fn request(
        &self,
        ([track, at], handle): ([usize; 2], Handle),
        (from, to): (Pos2, Pos2),
        modifiers: Modifiers,
    ) -> Option<Request> {
        let lane = self.rects[track];
        let time = |x: f32| self.view.time(f64::from(x - lane.left()));
        let (command, mut args) = match handle {
            Handle::Title => self.moved(track, time(to.x) - time(from.x), to.y, modifiers.shift)?,
            _ if from.x == to.x => return None,
            _ => edge_moved(handle, time(to.x), modifiers.alt),
        };
        set(&mut args, "track", Json::Number(track as f64));
        set(&mut args, "clip", Json::Number(at as f64));
        Some((command, args))
    }

    /// The command a drag on a title bar asks for: moving the clip `by` seconds, onto the track at
    /// the height `y`, or with Shift, `all`, every clip of its track; None for a drag that goes
    /// nowhere.
    fn moved(&self, track: usize, by: f64, y: f32, all: bool) -> Option<Request> {
        let onto = self.track_at(y).filter(|_| !all).unwrap_or(track);
        let goes = by != 0.0 || onto != track;
        let onto = ("onto", Json::Number(onto as f64));
        let args = [("by", Json::Number(by)), onto, ("all", Json::Bool(all))];
        goes.then(|| ("clip.move", Json::object(args)))
    }
}

/// The command a drag on an edge asks for: trimming the clip there to `to`, or with Alt
/// stretching it.
fn edge_moved(handle: Handle, to: f64, alt: bool) -> Request {
    let edge = if handle == Handle::Start {
        "start"
    } else {
        "end"
    };
    let command = if alt { "clip.stretch" } else { "clip.trim" };
    (
        command,
        Json::object([("edge", edge.into()), ("to", Json::Number(to))]),
    )
}

/// The pointer's shape over `handle`: a hand over a title bar, closed while `dragged`, and a
/// sideways arrow over an edge.
fn cursor(handle: Handle, dragged: bool) -> CursorIcon {
    match (handle, dragged) {
        (Handle::Title, true) => CursorIcon::Grabbing,
        (Handle::Title, false) => CursorIcon::Grab,
        _ => CursorIcon::ResizeHorizontal,
    }
}
