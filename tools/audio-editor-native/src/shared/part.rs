//! Parts of the window exposed to the accessibility interface by role and name, with their
//! bounds.

use eframe::egui::{Rect, Sense, Ui, UiBuilder, accesskit, accesskit::Role};

/// A part of the window over `rect`, exposed to the accessibility interface by role and name.
pub fn part(ui: &mut Ui, rect: Rect, role: Role, name: &str) -> Ui {
    let builder = UiBuilder::new().accessibility_role(role);
    placed(ui, rect, builder.accessibility_label(name))
}

/// A region of the window as `part` gives, which senses the pointer as `sense` says.
pub fn sensing_region(ui: &mut Ui, rect: Rect, name: &str, sense: Sense) -> Ui {
    sensing_part(ui, rect, (Role::Region, name), sense)
}

/// A part of the window as `part` gives, of `role` and named `name`, which senses the pointer
/// and the keyboard focus as `sense` says.
pub fn sensing_part(ui: &mut Ui, rect: Rect, (role, name): (Role, &str), sense: Sense) -> Ui {
    let builder = UiBuilder::new().accessibility_role(role).sense(sense);
    placed(ui, rect, builder.accessibility_label(name))
}

/// The part of the window `builder` makes over `rect`, with its bounds on the accessibility bus.
fn placed(ui: &mut Ui, rect: Rect, builder: UiBuilder) -> Ui {
    let mut part = ui.new_child(builder.max_rect(rect));
    part.expand_to_include_rect(rect);
    expose_bounds(&part, rect);
    part
}

/// Gives the accessibility interface the bounds of a named part of the window, `ui`, which lies
/// over `rect`, as a group of controls laid out in it, such as a Mixer strip, does once they are.
pub fn expose_bounds(ui: &Ui, rect: Rect) {
    let [x0, y0, x1, y1] = [rect.min.x, rect.min.y, rect.max.x, rect.max.y].map(f64::from);
    let bounds = accesskit::Rect { x0, y0, x1, y1 };
    ui.ctx()
        .accesskit_node_builder(ui.unique_id(), |node| node.set_bounds(bounds));
}

/// `count` rows sharing `rect`'s height equally, top first, such as a track's channels.
pub fn rows(rect: Rect, count: usize) -> impl Iterator<Item = Rect> {
    let height = rect.height() / count.max(1) as f32;
    (0..count).map(move |row| {
        let top = rect.top() + row as f32 * height;
        rect.with_min_y(top).with_max_y(top + height)
    })
}

/// Which of `count` equal rows of `rect` holds `y`, or the nearest.
pub fn row_at(rect: Rect, count: usize, y: f32) -> Rect {
    let rows = count.max(1) as f32;
    let height = rect.height() / rows;
    let row = ((y - rect.top()) / height).floor().clamp(0.0, rows - 1.0);
    let top = rect.top() + row * height;
    rect.with_min_y(top).with_max_y(top + height)
}
