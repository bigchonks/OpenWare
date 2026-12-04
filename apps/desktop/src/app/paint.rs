//! What the Openware app paints itself, in the theme's colours: the signature gradient of accent,
//! info and success, as the website draws it, and the glows behind the page and the tiles.

use eframe::egui::epaint::{Mesh, PathShape, PathStroke, RectShape, Shadow};
use eframe::egui::{
    Color32, CornerRadius, Painter, Pos2, Rect, Shape, Stroke, StrokeKind, Ui, pos2, vec2,
};
use openware_native::ui;

/// A colour between two, `part` of the way from `from` to `to`.
fn between(from: Color32, to: Color32, part: f32) -> Color32 {
    let channel =
        |a: u8, b: u8| (f32::from(a) + (f32::from(b) - f32::from(a)) * part).round() as u8;
    Color32::from_rgb(
        channel(from.r(), to.r()),
        channel(from.g(), to.g()),
        channel(from.b(), to.b()),
    )
}

/// A colour of the theme, see-through: `part` of it shows.
pub fn tint(color: Color32, part: f32) -> Color32 {
    color.gamma_multiply(part)
}

/// The signature gradient at `part` of its length, from 0 to 1: accent, then info, then success.
fn aurora(ui: &Ui, part: f32) -> Color32 {
    let [accent, info, success] = ["accent", "info", "success"].map(|token| ui::color(ui, token));
    if part < 0.55 {
        between(accent, info, part / 0.55)
    } else {
        between(info, success, (part - 0.55) / 0.45)
    }
}

/// Fills `rect` with the signature gradient, from its start to its end.
pub fn rule(ui: &Ui, rect: Rect) {
    let mut mesh = Mesh::default();
    for (column, part) in [0.0, 0.55, 1.0].into_iter().enumerate() {
        let x = rect.left() + rect.width() * part;
        let color = aurora(ui, part);
        mesh.colored_vertex(pos2(x, rect.top()), color);
        mesh.colored_vertex(pos2(x, rect.bottom()), color);
        if column > 0 {
            let at = column as u32 * 2;
            mesh.add_triangle(at - 2, at - 1, at);
            mesh.add_triangle(at - 1, at, at + 1);
        }
    }
    ui.painter().add(Shape::mesh(mesh));
}

/// The outline of a rectangle with round corners.
fn rounded(rect: Rect, radius: f32) -> Vec<Pos2> {
    const STEPS: usize = 8;
    let corners = [
        (rect.right() - radius, rect.top() + radius, -90.0_f32),
        (rect.right() - radius, rect.bottom() - radius, 0.0),
        (rect.left() + radius, rect.bottom() - radius, 90.0),
        (rect.left() + radius, rect.top() + radius, 180.0),
    ];
    let arc = |(x, y, from): (f32, f32, f32)| {
        (0..=STEPS).map(move |step| {
            let angle = (from + 90.0 * step as f32 / STEPS as f32).to_radians();
            pos2(x + radius * angle.cos(), y + radius * angle.sin())
        })
    };
    corners.into_iter().flat_map(arc).collect()
}

/// A hairline of the signature gradient around `rect`, with a faint ring of the accent outside
/// it: the website's search field. `lit` makes the ring stronger, as while the field has focus.
pub fn ring(ui: &Ui, rect: Rect, radius: f32, lit: bool) -> [Shape; 2] {
    let [accent, info, success] = ["accent", "info", "success"].map(|token| ui::color(ui, token));
    let hairline = PathStroke::new_uv(1.5, move |bounds: Rect, at: Pos2| {
        let part = ((at.x - bounds.left()) / bounds.width().max(1.0)).clamp(0.0, 1.0);
        if part < 0.55 {
            between(accent, info, part / 0.55)
        } else {
            between(info, success, (part - 0.55) / 0.45)
        }
    });
    let glow = Stroke::new(3.0, tint(accent, if lit { 0.38 } else { 0.14 }));
    let outer = RectShape::stroke(rect.expand(2.5), radius + 2.5, glow, StrokeKind::Outside);
    let line = PathShape::closed_line(rounded(rect.expand(1.0), radius + 1.0), hairline);
    [outer.into(), line.into()]
}

/// A glow across the top of `rect`: the accent in the middle and a little info at the end, fading
/// out downwards, as behind the website's pages.
pub fn glow(painter: &Painter, ui: &Ui, rect: Rect) {
    let [fill, info] = ["accent-fill", "info"].map(|token| ui::color(ui, token));
    let height = rect.height().min(280.0);
    let top = [tint(fill, 0.10), tint(fill, 0.34), tint(info, 0.12)];
    let mut mesh = Mesh::default();
    for (column, color) in top.into_iter().enumerate() {
        let x = rect.left() + rect.width() * column as f32 / 2.0;
        mesh.colored_vertex(pos2(x, rect.top()), color);
        mesh.colored_vertex(pos2(x, rect.top() + height), Color32::TRANSPARENT);
        if column > 0 {
            let at = column as u32 * 2;
            mesh.add_triangle(at - 2, at - 1, at);
            mesh.add_triangle(at - 1, at, at + 1);
        }
    }
    painter.add(Shape::mesh(mesh));
}

/// A soft light of `color` behind a square of `side` pixels at `rect`, such as an app's tile.
pub fn halo(painter: &Painter, rect: Rect, radius: CornerRadius, color: Color32) {
    let light = Shadow {
        offset: [0, 6],
        blur: (rect.width() * 0.5).min(40.0) as u8,
        spread: 0,
        color: tint(color, 0.45),
    };
    painter.add(light.as_shape(rect, radius));
}

/// The Openware mark, as the website draws it: three app tiles and a dot on an accent square.
pub fn mark(ui: &mut Ui, side: f32) {
    let (rect, _) = ui.allocate_exact_size(vec2(side, side), eframe::egui::Sense::hover());
    let [fill, ink] = ["accent-fill", "accent-fill-text"].map(|token| ui::color(ui, token));
    let painter = ui.painter();
    let unit = side / 24.0;
    painter.rect_filled(rect, 7.0 * unit, fill);
    let square = 5.0 * unit;
    for (x, y) in [(6.0, 6.0), (13.0, 6.0), (6.0, 13.0)] {
        let corner = rect.min + vec2(x * unit, y * unit);
        painter.rect_filled(
            Rect::from_min_size(corner, vec2(square, square)),
            1.5 * unit,
            ink,
        );
    }
    painter.circle_filled(rect.min + vec2(15.5 * unit, 15.5 * unit), 2.5 * unit, ink);
}
