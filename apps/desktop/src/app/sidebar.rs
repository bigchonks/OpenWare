//! The side of the window: the Suite mark, the sections of the catalog and the preferences.

use eframe::egui::accesskit::Role;
use eframe::egui::{
    Align, Align2, FontId, Layout, Rect, Response, RichText, Sense, Stroke, StrokeKind, Ui,
    UiBuilder, WidgetInfo, pos2, vec2,
};
use suite_native::text::{t, t_with};
use suite_native::{icons, ui};

use super::{Section, Window, paint};
use crate::model::session::View;

const ROW: f32 = 36.0;
const ICON: f32 = 18.0;

impl Section {
    fn icon(self) -> char {
        match self {
            Self::All => icons::LAYOUT_GRID,
            Self::Desktop => icons::MONITOR,
            Self::Browser => icons::GLOBE,
            Self::Installed => icons::PACKAGE,
            Self::Updates => icons::REFRESH_CW,
        }
    }
}

/// One row of the side: an icon and a name, as wide as the side. The chosen row is lit and has
/// a bar of the accent at its start. The accessibility interface finds it by `role` and `name`.
fn row(ui: &mut Ui, icon: char, name: &str, chosen: bool, role: Role) -> Response {
    let (rect, response) = ui.allocate_exact_size(vec2(ui.available_width(), ROW), Sense::click());
    let enabled = ui.is_enabled();
    response.widget_info(|| WidgetInfo::labeled(role, enabled, name));
    if role == Role::ListBoxOption {
        ui.ctx()
            .accesskit_node_builder(response.id, |node| node.set_selected(chosen));
    }
    let lit = chosen || response.hovered() || response.has_focus();
    let [text, muted, accent] = ["text", "text-muted", "accent"].map(|token| ui::color(ui, token));
    let radius = ui::size("radius");
    let painter = ui.painter().with_clip_rect(rect.intersect(ui.clip_rect()));
    if chosen {
        painter.rect_filled(rect, radius, paint::tint(text, 0.09));
        let bar = Rect::from_min_size(rect.left_center() - vec2(0.0, 8.0), vec2(3.0, 16.0));
        painter.rect_filled(bar, 2.0, accent);
    } else if response.hovered() {
        painter.rect_filled(rect, radius, ui::color(ui, "surface-hover"));
    }
    let start = rect.left() + ui::size("space-3");
    let glyph = if chosen { accent } else { muted };
    let at = pos2(start + ICON / 2.0, rect.center().y);
    painter.text(
        at,
        Align2::CENTER_CENTER,
        icon,
        FontId::proportional(ICON),
        glyph,
    );
    let ink = if lit { text } else { muted };
    let font = FontId::proportional(ui::size("font-size-md"));
    let at = pos2(start + ICON + ui::size("space-3"), rect.center().y);
    painter.text(at, Align2::LEFT_CENTER, name, font, ink);
    if response.has_focus() {
        let ring = Stroke::new(2.0, ui::color(ui, "focus"));
        ui.painter()
            .rect_stroke(rect.shrink(1.0), radius, ring, StrokeKind::Inside);
    }
    response
}

impl Window {
    pub(super) fn sidebar(&mut self, ui: &mut Ui, view: &View) {
        ui.spacing_mut().item_spacing.y = 2.0;
        ui.add_space(ui::size("space-2"));
        ui.horizontal(|ui| {
            ui.add_space(ui::size("space-2"));
            paint::mark(ui, 26.0);
            ui.add_space(ui::size("space-1"));
            let name = RichText::new(t("app.name"));
            ui.label(name.strong().size(ui::size("font-size-xl")));
        });
        ui.add_space(ui::size("space-5"));
        let sections = UiBuilder::new()
            .accessibility_role(Role::ListBox)
            .accessibility_label(t("section.name"));
        ui.scope_builder(sections, |ui| {
            for section in Section::EACH {
                let count = view.rows.iter().filter(|row| section.holds(row)).count();
                let name = t(section.key());
                // The number of updates is why the person looks there, so it is in the name.
                let name = match (section, count) {
                    (Section::Updates, 1..) => {
                        t_with("section.counted", &[("name", &name), ("count", &count)])
                    }
                    _ => name,
                };
                let chosen = self.section == section;
                if row(ui, section.icon(), &name, chosen, Role::ListBoxOption).clicked() {
                    self.section = section;
                }
            }
        });
        ui.with_layout(Layout::bottom_up(Align::Min), |ui| {
            ui.add_space(ui::size("space-2"));
            let name = t("menu.preferences");
            if row(ui, icons::SETTINGS, &name, self.preferences, Role::Button).clicked() {
                self.show_preferences();
            }
        });
    }
}
