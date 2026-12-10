//! Paints the editor's own parts, such as the Timeline and the clips, in the theme's tokens.

use eframe::egui::{
    Align2, Color32, FontId, Painter, Pos2, Rect, Stroke, StrokeKind, TextStyle, Ui,
};
use openware_native::ui;

/// Paints shapes and text in the colours of the window's theme, each named by its token.
#[derive(Clone)]
pub struct Pen {
    pub painter: Painter,
    dark: bool,
    font: FontId,
}

impl Pen {
    /// A pen painting over `ui`, writing in its small text style.
    pub fn new(ui: &Ui) -> Pen {
        Pen {
            painter: ui.painter().clone(),
            dark: ui.visuals().dark_mode,
            font: TextStyle::Small.resolve(ui.style()),
        }
    }

    /// The same pen, painting only inside `rect`.
    pub fn clipped(&self, rect: Rect) -> Self {
        let mut pen = self.clone();
        pen.painter = self.painter.with_clip_rect(rect);
        pen
    }

    /// A token's colour, such as accent's.
    pub fn color(&self, token: &str) -> Color32 {
        ui::color_of(self.dark, token)
    }

    pub fn fill(&self, rect: Rect, token: &str) {
        self.painter.rect_filled(rect, 0.0, self.color(token));
    }

    /// A token's colour laid thinly over `rect`, so that what is painted under it shows through.
    pub fn veil(&self, rect: Rect, token: &str) {
        let thin = self.color(token).gamma_multiply(0.5);
        self.painter.rect_filled(rect, 0.0, thin);
    }

    pub fn line(&self, points: [Pos2; 2], token: &str) {
        let stroke = Stroke::new(1.0, self.color(token));
        self.painter.line_segment(points, stroke);
    }

    /// An outline 2 pixels wide just inside `rect`, as the focus outline is drawn.
    pub fn outline(&self, rect: Rect, token: &str) {
        let stroke = Stroke::new(2.0, self.color(token));
        self.painter
            .rect_stroke(rect, 0.0, stroke, StrokeKind::Inside);
    }

    /// The height of a line of its text.
    pub fn line_height(&self) -> f32 {
        self.font.size
    }

    pub fn text(&self, at: Pos2, align: Align2, text: &str, token: &str) {
        let color = self.color(token);
        self.painter.text(at, align, text, self.font.clone(), color);
    }
}
