//! A text field that shows a value while the person is not typing in it, such as a time, and what
//! they type while they are.

use eframe::egui::{Id, Response, Ui};
use openware_native::ui;

/// How wide a field of a time as hh:mm:ss.mmm is.
pub const TIME_WIDTH: f32 = 120.0;

/// A text field named `name`, `width` wide, showing what `shown` gives while it does not have the
/// keyboard focus, and the text typed into it while it has; its response and the text it holds.
pub fn typed_text(
    ui: &mut Ui,
    (name, width): (&str, f32),
    shown: impl FnOnce() -> String,
) -> (Response, String) {
    let id = Id::unique(("typed text", name));
    let kept = ui.data(|data| data.get_temp::<String>(id));
    let mut text = kept.unwrap_or_else(shown);
    let response = ui::TextField::new(name, &mut text).width(width).show(ui);
    if response.has_focus() {
        ui.data_mut(|data| data.insert_temp(id, text.clone()));
    } else {
        ui.data_mut(|data| data.remove_temp::<String>(id));
    }
    (response, text)
}
