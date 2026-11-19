//! Forms: rows of a label and its control, as a dialog's or a panel's settings are laid out.

use super::dropdown::dropdown;
use super::field::{Number, Slider, checkbox, text_field};
use super::theme::size;
use egui::{Grid, Response, Ui, vec2};

/// The rows of a form. Each method adds one row: the control's name as its label, then the
/// control, named the same for the accessibility interface.
pub struct Form<'u> {
    ui: &'u mut Ui,
}

/// A form named `name`, which tells it from the other forms of the window, whose rows `add`
/// puts in it. The labels line up in one column and the controls in the next.
pub fn form<R>(ui: &mut Ui, name: &str, add: impl FnOnce(&mut Form) -> R) -> R {
    let grid = Grid::new(("form", name))
        .num_columns(2)
        .spacing(vec2(size("space-4"), size("space-2")));
    grid.show(ui, |ui| add(&mut Form { ui })).inner
}

impl Form<'_> {
    pub fn number(&mut self, number: Number) -> Response {
        let name = number.name().to_owned();
        self.row(&name, |ui| number.show(ui))
    }

    pub fn slider(&mut self, slider: Slider) -> Response {
        let name = slider.name().to_owned();
        self.row(&name, |ui| slider.show(ui))
    }

    pub fn text(&mut self, name: &str, text: &mut String) -> Response {
        self.row(name, |ui| text_field(ui, name, text))
    }

    /// A dropdown; the index of the option the person chooses, as [`dropdown`] gives.
    pub fn dropdown(&mut self, name: &str, options: &[&str], chosen: usize) -> Option<usize> {
        self.row(name, |ui| dropdown(ui, name, options, chosen))
    }

    /// A checkbox, in the controls' column with its name beside it.
    pub fn checkbox(&mut self, name: &str, on: &mut bool) -> Response {
        self.row("", |ui| checkbox(ui, name, on))
    }

    /// A row with `label` and any other control, or several in a row.
    pub fn row<R>(&mut self, label: &str, add: impl FnOnce(&mut Ui) -> R) -> R {
        self.ui.label(label);
        let inner = self.ui.horizontal(add).inner;
        self.ui.end_row();
        inner
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ui::testing::{Window, find};
    use egui::accesskit::Role;

    #[test]
    fn each_row_is_a_label_and_a_control_of_the_same_name_in_two_columns() {
        let window = Window::new();
        let (mut rate, mut gain, mut title, mut trim) = (44100.0, 0.5, String::new(), true);
        let mut lefts = Vec::new();
        let seen = window.show(|ui| {
            lefts.clear();
            form(ui, "Export settings", |form| {
                let number = Number::new("Sample rate", &mut rate, 8000.0..=192_000.0);
                lefts.push(form.number(number.unit("Hz")).rect.left());
                lefts.push(
                    form.slider(Slider::new("Gain", &mut gain, 0.0..=1.0))
                        .rect
                        .left(),
                );
                lefts.push(form.text("Title", &mut title).rect.left());
                form.dropdown("Format", &["WAV", "FLAC"], 0);
                lefts.push(form.checkbox("Trim blank space", &mut trim).rect.left());
            });
        });
        find(&seen, Role::SpinButton, "Sample rate");
        find(&seen, Role::Slider, "Gain");
        find(&seen, Role::TextInput, "Title");
        find(&seen, Role::ComboBox, "Format");
        find(&seen, Role::CheckBox, "Trim blank space");
        assert!(lefts.iter().all(|left| *left == lefts[0]), "{lefts:?}");
    }
}
