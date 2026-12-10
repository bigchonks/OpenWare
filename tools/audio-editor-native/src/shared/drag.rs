//! Following a drag of the pointer from where it was pressed.

use eframe::egui::{Id, Pos2, Response, Ui};

/// Where the pointer was pressed and where it is now, while a drag of `response` lasts and as it
/// ends; the press is kept under `id` from the drag's start.
pub fn drag_points(ui: &Ui, response: &Response, id: Id) -> Option<(Pos2, Pos2)> {
    if response.drag_started() {
        let origin = ui.input(|input| input.pointer.press_origin());
        ui.data_mut(|data| data.insert_temp(id, origin));
    }
    let from = ui
        .data(|data| data.get_temp::<Option<Pos2>>(id))
        .flatten()?;
    if response.drag_stopped() {
        ui.data_mut(|data| data.remove::<Option<Pos2>>(id));
    }
    let to = ui.input(|input| input.pointer.latest_pos())?;
    (response.dragged() || response.drag_stopped()).then_some((from, to))
}
