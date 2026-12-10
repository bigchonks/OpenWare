//! Filter Curve EQ's curve: points to click, drag or step.

use crate::model::effect::{Field, checked, number};
use crate::shared::filter::{curve_gain, curve_points, curve_setting};
use crate::shared::{json::Json, part::sensing_part, text::translate};
use eframe::egui::accesskit::Role;
use eframe::egui::{EventFilter, Key, Modifiers, Pos2, Rect, Sense, Stroke, Ui, vec2};
use openware_native::{text::t, text::t_with, ui};

/// Frequencies shown, Hz.
const SHOWN: (f64, f64) = (20.0, 20_000.0);
/// Grab distance, px.
const REACH: f32 = 8.0;
/// The colour behind the curve.
const CURVE_BACKGROUND: &str = "surface-sunken";
/// The colour of the grid lines across the curve.
const CURVE_GRID: &str = "border";
/// The colour of the curve and its points.
const CURVE_LINE: &str = "accent";

/// Rect, top/bottom dB, frequency scale.
struct Plot {
    rect: Rect,
    gains: (f64, f64),
    linear: bool,
}

impl Plot {
    /// (Hz, dB) at `pos`, clamped to the plot.
    fn point(&self, pos: Pos2) -> (f64, f64) {
        let share = (pos - self.rect.min) / self.rect.size();
        let [across, down] = [share.x, share.y].map(|share| f64::from(share).clamp(0.0, 1.0));
        let frequency = match self.linear {
            true => SHOWN.0 + across * (SHOWN.1 - SHOWN.0),
            false => SHOWN.0 * (SHOWN.1 / SHOWN.0).powf(across),
        };
        let gain = self.gains.0 - down * (self.gains.0 - self.gains.1);
        (frequency, gain)
    }

    fn pos(&self, (frequency, gain): (f64, f64)) -> Pos2 {
        let across = match self.linear {
            true => (frequency - SHOWN.0) / (SHOWN.1 - SHOWN.0),
            false => (frequency / SHOWN.0).ln() / (SHOWN.1 / SHOWN.0).ln(),
        };
        let down = (self.gains.0 - gain) / (self.gains.0 - self.gains.1);
        self.rect.min + vec2(across as f32, down as f32) * self.rect.size()
    }
}

/// Curve group, Flatten, Invert; the points, if changed.
pub(super) fn curve_field(ui: &mut Ui, field: &Field, settings: &Json) -> Option<Json> {
    let shown = curve_points(settings.get(field.arg));
    let mut points = shown.clone();
    ui.vertical(|ui| {
        let rect = ui.allocate_exact_size(vec2(480.0, 240.0), Sense::hover()).0;
        let plot = Plot {
            rect,
            gains: (number(settings, "top"), number(settings, "bottom")),
            linear: checked(settings, "linearFrequencyScale"),
        };
        let label = translate(field.label);
        let part = (Role::Group, label.as_str());
        let mut curve = sensing_part(ui, rect, part, Sense::CLICK | Sense::DRAG);
        drag_points(&curve, &plot, &mut points);
        step_points(&mut curve, &plot, &mut points);
        draw(&curve, &plot, &points, checked(settings, "showGridLines"));
        ui.horizontal(|ui| {
            if ui::button(ui, &t("Flatten")).clicked() {
                points.clear();
            }
            if ui::button(ui, &t("Invert")).clicked() {
                points.iter_mut().for_each(|point| point.1 = -point.1);
            }
        });
    });
    (points != shown).then(|| curve_setting(&points))
}

/// Press grabs or adds a point; dragging moves it.
fn drag_points(curve: &Ui, plot: &Plot, points: &mut Vec<(f64, f64)>) {
    let response = curve.response();
    let id = curve.unique_id().with("held");
    let mut held: Option<(f64, f64)> = curve.data(|data| data.get_temp(id)).flatten();
    if response.clicked() || response.drag_started() {
        let origin = curve.input(|input| input.pointer.press_origin());
        let pressed = origin.or(response.interact_pointer_pos());
        held = pressed.map(|pos| hold(plot, points, pos));
    }
    let pointer = response.interact_pointer_pos();
    if let (Some(point), Some(pos), true) = (held, pointer, response.dragged()) {
        let moved = plot.point(pos);
        let holding = points.iter_mut().filter(|kept| **kept == point);
        holding.for_each(|kept| *kept = moved);
        held = Some(moved);
    }
    curve.data_mut(|data| data.insert_temp(id, held));
}

/// The point within REACH of `pos`, else a new one.
fn hold(plot: &Plot, points: &mut Vec<(f64, f64)>, pos: Pos2) -> (f64, f64) {
    let near = points.iter().find(|x| plot.pos(**x).distance(pos) <= REACH);
    near.copied().unwrap_or_else(|| {
        points.push(plot.point(pos));
        plot.point(pos)
    })
}

/// A slider per point (Point at 100 Hz); arrows step 1 dB.
fn step_points(curve: &mut Ui, plot: &Plot, points: &mut [(f64, f64)]) {
    for (index, point) in points.iter_mut().enumerate() {
        let rect = Rect::from_center_size(plot.pos(*point), vec2(2.0, 2.0) * REACH);
        let id = curve.unique_id().with(index);
        let handle = curve.interact(rect, id, Sense::focusable_noninteractive());
        curve.ctx().accesskit_node_builder(id, |node| {
            node.set_role(Role::Slider);
            let frequency = point.0.round();
            node.set_label(t_with(
                "Point at {frequency} Hz",
                &[("frequency", &frequency)],
            ));
            node.set_numeric_value(point.1);
        });
        if handle.has_focus() {
            let arrows = EventFilter {
                vertical_arrows: true,
                ..EventFilter::default()
            };
            curve.memory_mut(|memory| memory.set_focus_lock_filter(id, arrows));
            let pressed = |key| curve.input_mut(|input| input.consume_key(Modifiers::NONE, key));
            let step =
                f64::from(i8::from(pressed(Key::ArrowUp)) - i8::from(pressed(Key::ArrowDown)));
            point.1 = (point.1 + step).clamp(plot.gains.1, plot.gains.0);
        }
    }
}

fn draw(ui: &Ui, plot: &Plot, points: &[(f64, f64)], grid: bool) {
    let painter = ui.painter_at(plot.rect);
    painter.rect_filled(plot.rect, 0.0, ui::color(ui, CURVE_BACKGROUND));
    let stroke = Stroke::new(1.0, ui::color(ui, CURVE_GRID));
    if grid {
        for frequency in [100.0, 1000.0, 10_000.0] {
            painter.vline(plot.pos((frequency, 0.0)).x, plot.rect.y_range(), stroke);
        }
        for ten in -12..=6 {
            let y = plot.pos((SHOWN.0, f64::from(ten) * 10.0)).y;
            painter.hline(plot.rect.x_range(), y, stroke);
        }
    }
    let at = |x: usize| {
        let (frequency, _) = plot.point(plot.rect.min + vec2(x as f32, 0.0));
        plot.pos((frequency, curve_gain(points, frequency)))
    };
    let line = (0..=plot.rect.width() as usize).map(at).collect();
    let accent = ui::color(ui, CURVE_LINE);
    painter.line(line, Stroke::new(2.0, accent));
    for point in points {
        painter.circle_filled(plot.pos(*point), 4.0, accent);
    }
}
