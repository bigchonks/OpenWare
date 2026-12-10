//! A label track's labels along the timeline (audio.labels): each label's group with its line, or
//! lines for a region, and its text, a click on which opens it for typing; and dragging a line or
//! the text to move the label.

use super::label_text::{label_args, label_text, open_text};
use crate::model::label::Label;
use crate::model::project::{Project, View};
use crate::model::session::Request;
use crate::shared::part::{part, sensing_region};
use crate::shared::{drag::drag_points, json::Json};
use eframe::egui::{Align2, CursorIcon, FontId, Galley, Id, Pos2, Rect, Response, Sense, Stroke};
use eframe::egui::{StrokeKind, Ui, WidgetInfo, accesskit::Role, pos2, vec2};
use openware_native::text::{t, t_with};
use std::sync::Arc;

/// How far either side of a label's line a drag moves it, in pixels.
const LINE: f32 = 4.0;
/// Where a label's text box sits below the top of its track, and its height, in pixels.
const BOX_TOP: f32 = 6.0;
const BOX_HEIGHT: f32 = 20.0;

/// The part of a label a drag starts on: its start line, its end line, or its text.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Handle {
    Start,
    End,
    Text,
}

/// Where a label track's labels lie: the track's index, its rect along the timeline, and the
/// view of the timeline.
struct Lane<'a> {
    track: usize,
    rect: Rect,
    view: &'a View,
}

/// The labels of the label track at `index` of `project` along `rect`, over a region whose drags
/// select time as an audio track's waveform does; then that rect with the region's pointer
/// response, and the commands the labels ask for.
pub fn label_lane(
    ui: &mut Ui,
    rect: Rect,
    project: &Project,
    index: usize,
) -> ((Rect, Response), Vec<Request>) {
    let mut region = sensing_region(ui, rect, &t("Labels"), Sense::CLICK | Sense::DRAG);
    let lane = Lane {
        track: index,
        rect,
        view: &project.view,
    };
    let labels = project.tracks[index].labels.as_deref().unwrap_or_default();
    let labels = labels.iter().enumerate();
    let requests = labels.filter_map(|(at, label)| lane.label(&mut region, label, at));
    let requests = requests.collect();
    ((rect, region.response()), requests)
}

impl Lane<'_> {
    fn x(&self, time: f64) -> f32 {
        self.rect.left() + self.view.x(time) as f32
    }

    fn time(&self, x: f32) -> f64 {
        self.view.time(f64::from(x - self.rect.left())).max(0.0)
    }

    /// The group of `label`, the one at `at` on the track, named after its text and span while it
    /// is in view, with its text box, or the Label text textbox while its text is edited; then
    /// the command its text or a drag asks for.
    fn label(&self, ui: &mut Ui, label: &Label, at: usize) -> Option<Request> {
        let lines = [label.start, label.end].map(|time| self.x(time));
        let font = FontId::proportional(13.0);
        let galley =
            ui.painter()
                .layout_no_wrap(label.text.clone(), font, ui.visuals().text_color());
        let width = (galley.size().x + 12.0).max(24.0);
        let top = self.rect.top() + BOX_TOP;
        let text_box = Rect::from_min_size(pos2(lines[0] + LINE, top), vec2(width, BOX_HEIGHT));
        let right = lines[1].max(text_box.right()) + LINE;
        let span = Rect::from_x_y_ranges(lines[0] - LINE..=right, self.rect.y_range());
        let shown = span.intersect(self.rect);
        if !shown.is_positive() {
            return None;
        }
        let mut group = part(ui, shown, Role::Group, &label_name(label));
        draw(&group, self.rect, (lines, text_box), galley);
        match label_text(&mut group, text_box, (label, [self.track, at])) {
            Some(request) => request,
            None => self.handles(&mut group, (label, at), lines, text_box),
        }
    }

    /// The drags of a label's lines and text, and a click on its text, which opens it for typing;
    /// then the command a drag asks for once it ends, with a line where it takes the label while
    /// it lasts.
    fn handles(
        &self,
        ui: &mut Ui,
        (label, at): (&Label, usize),
        lines: [f32; 2],
        text_box: Rect,
    ) -> Option<Request> {
        let id = Id::unique(("label text box", self.track, at));
        let text = ui.interact(text_box, id, Sense::click_and_drag());
        text.widget_info(|| WidgetInfo::labeled(Role::Label, true, &label.text));
        if text.clicked() {
            open_text(ui.ctx(), [self.track, at], &label.text);
        }
        let ends = [(Handle::Start, lines[0]), (Handle::End, lines[1])];
        let ends = ends
            .into_iter()
            .take(if label.end > label.start { 2 } else { 1 });
        let mut handles = vec![(Handle::Text, text)];
        handles.extend(ends.map(|(handle, x)| (handle, self.line_drag(ui, x, (at, handle)))));
        let (handle, points, stopped) = handles.iter().find_map(|(handle, response)| {
            let points = drag_points(ui, response, response.id)?;
            Some((*handle, points, response.drag_stopped()))
        })?;
        let stroke = Stroke::new(2.0, ui.visuals().selection.bg_fill);
        ui.painter_at(self.rect)
            .vline(points.1.x, self.rect.y_range(), stroke);
        stopped.then(|| self.moved(label, at, handle, points))
    }

    /// A drag handle over a label's line at `x`, the line of `handle` of the label at `at`, which
    /// shows the pointer as a resize while over it.
    fn line_drag(&self, ui: &mut Ui, x: f32, (at, handle): (usize, Handle)) -> Response {
        let rect = Rect::from_x_y_ranges(x - LINE..=x + LINE, self.rect.y_range());
        let id = Id::unique(("label line", self.track, at, handle as u8));
        let response = ui.interact(rect, id, Sense::DRAG);
        if response.hovered() || response.dragged() {
            ui.ctx().set_cursor_icon(CursorIcon::ResizeHorizontal);
        }
        response
    }

    /// The label.set that moves `label`, the one at `at`, as a drag of `handle` from `from` to
    /// `to` does: a point label's line moves the label, a region's line moves that end, and the
    /// text moves the whole label.
    fn moved(&self, label: &Label, at: usize, handle: Handle, (from, to): (Pos2, Pos2)) -> Request {
        let (start, end) = match handle {
            Handle::Start if label.end > label.start => (self.time(to.x), label.end),
            Handle::Start => (self.time(to.x), self.time(to.x)),
            Handle::End => (label.start, self.time(to.x)),
            Handle::Text => {
                let by = self.time(to.x) - self.time(from.x);
                (label.start + by, label.end + by)
            }
        };
        let times = [("start", Json::Number(start)), ("end", Json::Number(end))];
        ("label.set", label_args([self.track, at], times))
    }
}

/// How the interface names `label`: its text, which stays as typed, and its span, such as Verse,
/// 0.500 to 0.800 s, or Intro, 0.200 s for a point label.
fn label_name(label: &Label) -> String {
    let start = format!("{:.3}", label.start);
    let text = &label.text;
    if label.end > label.start {
        let end = format!("{:.3}", label.end);
        return t_with(
            "{name}, {start} to {end} s",
            &[("name", text), ("start", &start), ("end", &end)],
        );
    }
    t_with("{name}, {start} s", &[("name", text), ("start", &start)])
}

/// Draws a label within `rect`: its line at each of `lines`, joined for a region, and its text in
/// `text_box`.
fn draw(ui: &Ui, rect: Rect, (lines, text_box): ([f32; 2], Rect), text: Arc<Galley>) {
    let (painter, visuals) = (ui.painter_at(rect), ui.visuals());
    let accent = Stroke::new(1.5, visuals.selection.bg_fill);
    for x in lines {
        painter.vline(x, rect.y_range(), accent);
    }
    painter.hline(lines[0]..=lines[1], text_box.center().y, accent);
    painter.rect_filled(text_box, 3.0, visuals.window_fill);
    let border = visuals.widgets.noninteractive.bg_stroke;
    painter.rect_stroke(text_box, 3.0, border, StrokeKind::Inside);
    let at = text_box.left_center() + vec2(6.0, 0.0);
    let corner = Align2::LEFT_CENTER.anchor_size(at, text.size()).min;
    painter.galley(corner, text, visuals.text_color());
}
