//! Where a track's content lies along the timeline in the track area, and how its clips, waveform,
//! selection and play head are drawn there.

use super::pen::Pen;
use crate::features::{clips, tracks, waveform};
use crate::model::project::{Clip, Project, Selection, View};
use crate::model::transport::{State, Transport};
use crate::shared::part::{part, rows, sensing_region};
use eframe::egui::{Align2, Color32, Rect, Response, Sense, Stroke, Ui, accesskit::Role};
use eframe::egui::{pos2, vec2};
use openware_native::text::{t, t_with};
use openware_native::ui;

/// The height of a clip's title bar.
const TITLE_HEIGHT: &str = "control-height-small";

/// The height of a clip's title bar, which holds a small icon button: its Clip menu.
pub(super) fn title_height() -> f32 {
    ui::size(TITLE_HEIGHT)
}

/// The name of `clip`'s group: the clip's own name and its span in seconds, from its start to
/// `end`.
fn clip_name(clip: &Clip, end: f64) -> String {
    let [start, end] = [clip.start, end].map(|time| format!("{time:.3}"));
    let values: [(&str, &dyn std::fmt::Display); 3] =
        [("name", &clip.name), ("start", &start), ("end", &end)];
    t_with("{name}, {start} to {end} s", &values)
}

/// Where a track's content goes on the timeline, and how it is drawn.
pub(super) struct Lane<'a> {
    pub(super) rect: Rect,
    pub(super) view: &'a View,
}

impl Lane<'_> {
    fn x(&self, time: f64) -> f32 {
        self.rect.left() + self.view.x(time) as f32
    }

    /// A clip's group, named after the clip and its span, with its title bar along its top; then
    /// the title bar's rect while the clip is in view.
    pub(super) fn clip(&self, ui: &mut Ui, clip: &Clip, rate: f64) -> Option<Rect> {
        let end = clip.end(rate);
        let [from, to] = [clip.start, end].map(|time| self.x(time));
        let span = self.rect.with_min_x(from).with_max_x(to);
        let span = span.intersect(self.rect);
        if span.width() <= 0.0 {
            return None;
        }
        let name = clip_name(clip, end);
        let pen = Pen::new(&part(ui, span, Role::Group, &name));
        let title = span.with_max_y(span.top() + title_height());
        pen.fill(span, "surface-raised");
        pen.fill(title, "accent-subtle");
        let at = title.left_center() + vec2(6.0, 0.0);
        let label = pen.clipped(title);
        label.text(at, Align2::LEFT_CENTER, &clip.name, "text");
        Some(title)
    }

    /// The track's audio, below the clips' title bars.
    pub(super) fn audio(&self) -> Rect {
        self.rect.with_min_y(self.rect.top() + title_height())
    }

    /// The selected time across the track's audio while the track is `selected`, and the play
    /// head.
    pub(super) fn marks(&self, ui: &Ui, project: &Project, selected: bool) {
        if selected {
            self.selection(ui, &project.selection, self.audio(), false);
        }
        self.play_head(ui, &project.transport);
    }

    /// The selected time across `rect` in accent-subtle, or the cursor as a line: under a
    /// waveform, or as a veil over a spectrogram while `veiled`, so that its picture shows
    /// through.
    pub(super) fn selection(&self, ui: &Ui, selection: &Selection, rect: Rect, veiled: bool) {
        let pen = Pen::new(ui).clipped(rect);
        let [from, to] = [selection.start, selection.end].map(|time| self.x(time));
        let selected = rect.with_min_x(from).with_max_x(to);
        match (to > from, veiled) {
            (true, false) => pen.fill(selected, "accent-subtle"),
            (true, true) => pen.veil(selected, "accent-subtle"),
            (false, _) => pen.line([pos2(from, rect.top()), pos2(from, rect.bottom())], "text"),
        }
    }

    /// The play head as a line in danger across the track while playing or paused.
    pub(super) fn play_head(&self, ui: &Ui, transport: &Transport) {
        if transport.state != State::Stopped {
            let x = self.x(transport.position);
            let pen = Pen::new(ui).clipped(self.rect);
            pen.line(
                [pos2(x, self.rect.top()), pos2(x, self.rect.bottom())],
                "danger",
            );
        }
    }

    /// The Waveform region of the track at `index` of `project` over `rect`, a row per
    /// channel, left on top; then the pointer's response there. Envelopes show with the Envelope
    /// tool or Multi-Tool.
    pub(super) fn waveform(
        &self,
        ui: &mut Ui,
        (project, index): (&Project, usize),
        rect: Rect,
    ) -> Response {
        let track = &project.tracks[index];
        let region = sensing_region(ui, rect, &t("Waveform"), Sense::CLICK | Sense::DRAG);
        let pen = Pen::new(&region);
        let wave = pen.color(tracks::wave_color(track));
        let colors = [wave, wave.lerp_to_gamma(Color32::WHITE, 0.45)];
        let strokes = [colors[0], colors[1], pen.color("danger")];
        let rows = rows(rect, track.channels);
        let strokes = strokes.map(|color| Stroke::new(1.0, color));
        for (row, shapes) in waveform::track_shapes(rows, project, index, strokes) {
            pen.clipped(row).painter.extend(shapes);
        }
        if matches!(self.view.tool, "envelope" | "multi") {
            let stroke = Stroke::new(1.5, pen.color("info"));
            let shapes = clips::envelope_shapes(rect, track, self.view, stroke);
            pen.clipped(rect).painter.extend(shapes);
        }
        region.response()
    }
}
