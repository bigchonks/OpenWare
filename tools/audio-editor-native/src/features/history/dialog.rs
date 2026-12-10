//! The History dialog, a window that stays open beside the main window.

use crate::model::history::History;
use crate::model::session::Request;
use crate::shared::{json::Json, text::translate};
use eframe::egui::Ui;
use openware_native::{text::t, ui};

/// The History dialog while `open`, listing every step in its Manage history listbox with the
/// current one selected, each in the language the editor is shown in where the catalog has it;
/// choosing another goes to it. Its close button, or Escape while the focus is inside it, closes
/// it.
pub fn history_dialog(ui: &Ui, history: &History, open: &mut bool) -> Option<Request> {
    let steps: Vec<String> = history
        .steps
        .iter()
        .map(|step| translate(&step.description))
        .collect();
    let steps: Vec<&str> = steps.iter().map(String::as_str).collect();
    let current = history.current;
    let chosen = ui::window(ui.ctx(), &t("History"), open, |ui| {
        ui::list(ui, &t("Manage history"), &steps, Some(current))
    });
    let chosen = chosen.flatten().filter(|chosen| *chosen != current);
    let step = |step: usize| Json::object([("step", Json::Number(step as f64))]);
    chosen.map(|chosen| ("history.go", step(chosen)))
}
