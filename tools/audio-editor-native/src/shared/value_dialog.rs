//! A dialog that asks for one value, such as a name: its fields, then Cancel and OK.

use crate::shared::text::translate;
use eframe::egui::{Id, Key, Response, Ui};
use openware_native::text::t;
use openware_native::ui::{self, Choice};

/// The field of a dialog, taking the keyboard focus while it is outside the dialog, as a dialog
/// takes it on opening; then whether Enter kept what was typed.
pub fn entered(ui: &Ui, field: &Response) -> bool {
    let enter = field.lost_focus() && ui.input(|input| input.key_pressed(Key::Enter));
    let focused = ui.memory(|memory| memory.focused());
    let focused = focused.and_then(|id| ui.ctx().read_response(id));
    if !enter && focused.is_none_or(|focused| focused.layer_id != ui.layer_id()) {
        field.request_focus();
    }
    enter
}

/// The dialog titled `title`, in the language the editor is shown in, while `id` holds what it asks for: the fields `fields` shows, which
/// say whether Enter kept them, then Cancel and OK. Then what it asked for, once Enter or OK keeps
/// it; Cancel and Escape close it unchanged.
pub fn value_dialog<T: Clone + Send + Sync + 'static>(
    ui: &Ui,
    (id, title): (Id, &str),
    fields: impl FnOnce(&mut Ui, &mut T) -> bool,
) -> Option<T> {
    let mut value = ui.data(|data| data.get_temp::<T>(id))?;
    let shown = ui::dialog(ui.ctx(), &translate(title), |ui| {
        let enter = fields(ui, &mut value);
        let choice = ui::dialog_buttons(ui, &t("OK"), true);
        (
            enter || choice == Some(Choice::Apply),
            choice == Some(Choice::Cancel),
        )
    });
    let (keep, cancel) = shown.inner;
    if !(keep || cancel || shown.dismissed) {
        ui.data_mut(|data| data.insert_temp(id, value));
        return None;
    }
    ui.data_mut(|data| data.remove::<T>(id));
    keep.then_some(value)
}
