//! A message with OK over the main window, such as an alert of a problem.

use crate::shared::text::translate;
use eframe::egui::Ui;
use openware_native::ui;

/// The name of the message that shows a problem the editor has no other name for.
const PROBLEM: &str = "Error";

/// Shows a message with OK, carrying its text as its description: a dialog named `title`, or
/// without one a dialog named Error, both in the language the editor is shown in where the
/// catalog has them. True once OK or Escape closes it.
pub(super) fn message(ui: &Ui, title: Option<&str>, text: &str) -> bool {
    let title = translate(title.unwrap_or(PROBLEM));
    ui::message_dialog(ui.ctx(), &title, &translate(text))
}
