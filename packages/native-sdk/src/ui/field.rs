//! Fields: number, text, slider, checkbox and radio button, each named for the accessibility
//! interface by the name its spec gives it.

use super::button::focus_ring;
use super::theme::{color, size};
use egui::style::Widgets;
use egui::{
    DragValue, EventFilter, Key, Modifiers, Response, RichText, Stroke, TextEdit, Ui, vec2,
};
use std::ops::RangeInclusive;

/// Gives the controls added until [`restore`] the look of an input: sunken, with an edge.
pub(super) fn input_look(ui: &mut Ui) -> Widgets {
    let before = ui.visuals().widgets.clone();
    let (fill, edge) = (color(ui, "surface-sunken"), color(ui, "border-strong"));
    let focus = Stroke::new(2.0, color(ui, "focus"));
    let widgets = &mut ui.visuals_mut().widgets;
    for state in [
        &mut widgets.inactive,
        &mut widgets.hovered,
        &mut widgets.active,
        &mut widgets.open,
    ] {
        state.bg_fill = fill;
        state.weak_bg_fill = fill;
        state.bg_stroke = Stroke::new(1.0, edge);
    }
    widgets.active.bg_stroke = focus;
    before
}

pub(super) fn restore(ui: &mut Ui, before: Widgets) {
    ui.visuals_mut().widgets = before;
}

pub(super) fn name(ui: &Ui, response: &Response, name: &str) {
    ui.ctx()
        .accesskit_node_builder(response.id, |node| node.set_label(name));
}

/// A number field: a spin button. Up and Down step it, typing replaces its value, and dragging
/// across it changes it.
pub struct Number<'a> {
    name: &'a str,
    value: &'a mut f64,
    range: RangeInclusive<f64>,
    step: f64,
    decimals: usize,
    unit: &'a str,
}

impl<'a> Number<'a> {
    /// A field named `name` for `value`, kept inside `range`. It steps by 1 and shows whole
    /// numbers until [`Number::step`] says otherwise.
    pub fn new(name: &'a str, value: &'a mut f64, range: RangeInclusive<f64>) -> Self {
        Self {
            name,
            value,
            range,
            step: 1.0,
            decimals: 0,
            unit: "",
        }
    }

    pub(super) fn name(&self) -> &'a str {
        self.name
    }

    /// How much Up, Down and a drag of one pixel change the value. A step below 1 shows the
    /// decimals it needs.
    pub fn step(mut self, step: f64) -> Self {
        self.step = step;
        self.decimals = (-step.log10()).ceil().clamp(0.0, 6.0) as usize;
        self
    }

    /// The unit shown after the number, such as `dB` or `Hz`.
    pub fn unit(mut self, unit: &'a str) -> Self {
        self.unit = unit;
        self
    }

    /// Shows the field. `changed()` of what it returns says the person changed the value.
    pub fn show(self, ui: &mut Ui) -> Response {
        let before = input_look(ui);
        let suffix = match self.unit {
            "" => String::new(),
            unit => format!(" {unit}"),
        };
        let field = DragValue::new(self.value)
            .range(self.range)
            .speed(self.step)
            .fixed_decimals(self.decimals)
            .suffix(suffix)
            .min_size(vec2(88.0, size("control-height")));
        let response = ui.add(field);
        restore(ui, before);
        name(ui, &response, self.name);
        response
    }
}

/// A text field of one line named `name`. `changed()` says the text changed, and `lost_focus()`
/// that the person left the field, which Enter also does.
pub fn text_field(ui: &mut Ui, name: &str, text: &mut String) -> Response {
    TextField::new(name, text).show(ui)
}

/// A text field of one line with a width or a hint of its own; [`text_field`] is the plain one.
pub struct TextField<'a> {
    name: &'a str,
    text: &'a mut String,
    width: Option<f32>,
    hint: &'a str,
}

impl<'a> TextField<'a> {
    /// A field named `name` for `text`.
    pub fn new(name: &'a str, text: &'a mut String) -> Self {
        Self {
            name,
            text,
            width: None,
            hint: "",
        }
    }

    /// How wide the field is, in pixels, where the usual width does not suit: a short field for
    /// a time, a long one for a path.
    pub fn width(mut self, width: f32) -> Self {
        self.width = Some(width);
        self
    }

    /// Quieter text shown while the field is empty, such as Search.
    pub fn hint(mut self, hint: &'a str) -> Self {
        self.hint = hint;
        self
    }

    /// Shows the field. `changed()` says the text changed, and `lost_focus()` that the person
    /// left the field, which Enter also does.
    pub fn show(self, ui: &mut Ui) -> Response {
        let before = input_look(ui);
        let margin = vec2(size("space-3"), size("space-1") + 2.0);
        let mut edit = TextEdit::singleline(self.text)
            .margin(margin)
            .hint_text(self.hint);
        if let Some(width) = self.width {
            edit = edit.desired_width(width);
        }
        let response = ui.add(edit);
        restore(ui, before);
        name(ui, &response, self.name);
        response
    }
}

/// A slider. Dragging moves it, and Right and Up raise it and Left and Down lower it, whichever
/// way it lies.
pub struct Slider<'a> {
    name: &'a str,
    value: &'a mut f64,
    range: RangeInclusive<f64>,
    step: f64,
    vertical: bool,
    length: Option<f32>,
}

impl<'a> Slider<'a> {
    /// A slider named `name` for `value` over `range`, lying across.
    pub fn new(name: &'a str, value: &'a mut f64, range: RangeInclusive<f64>) -> Self {
        Self {
            name,
            value,
            range,
            step: 0.0,
            vertical: false,
            length: None,
        }
    }

    pub(super) fn name(&self) -> &'a str {
        self.name
    }

    /// The step the value moves by. Without one it moves freely, and a key moves it a hundredth
    /// of its range.
    pub fn step(mut self, step: f64) -> Self {
        self.step = step;
        self
    }

    /// Stands the slider upright, its highest value at the top, as a mixer's fader is.
    pub fn vertical(mut self) -> Self {
        self.vertical = true;
        self
    }

    /// How long the rail is, in pixels, where the usual length does not suit.
    pub fn length(mut self, length: f32) -> Self {
        self.length = Some(length);
        self
    }

    /// Shows the slider. `changed()` of what it returns says the person moved it. Show the value
    /// beside it yourself, in the form the tool reads it in.
    pub fn show(self, ui: &mut Ui) -> Response {
        let before = (*ui.style()).clone();
        let (accent, surface) = (color(ui, "accent-fill"), color(ui, "surface"));
        let rail = color(ui, "border-strong");
        // egui draws the handle two fifths of the row's height in radius: 16 pixels across.
        ui.spacing_mut().interact_size.y = 20.0;
        if let Some(length) = self.length {
            ui.spacing_mut().slider_width = length;
        }
        let visuals = ui.visuals_mut();
        visuals.selection.bg_fill = accent;
        visuals.widgets.inactive.bg_fill = rail;
        let (low, high) = (*self.range.start(), *self.range.end());
        let mut slider = egui::Slider::new(self.value, self.range).show_value(false);
        if self.step > 0.0 {
            slider = slider.step_by(self.step);
        }
        if self.vertical {
            slider = slider.vertical();
        }
        let mut response = ui.add(slider);
        ui.set_style(before);
        let step = if self.step > 0.0 {
            self.step
        } else {
            (high - low) / 100.0
        };
        let moved = other_arrows(ui, &response, self.vertical) as f64 * step;
        if moved != 0.0 {
            *self.value = (*self.value + moved).clamp(low, high);
            response.mark_changed();
        }
        // egui paints the handle at rest in the rail's colour, so the suite's goes over it.
        let rect = response.rect;
        let radius = rect.width().min(rect.height()) / 2.5;
        let part = ((*self.value - low) / (high - low)).clamp(0.0, 1.0) as f32;
        let centre = if self.vertical {
            let travel = rect.y_range().shrink(radius);
            egui::pos2(rect.center().x, egui::lerp(travel.max..=travel.min, part))
        } else {
            egui::pos2(
                egui::lerp(rect.x_range().shrink(radius), part),
                rect.center().y,
            )
        };
        let ring = Stroke::new(2.0, surface);
        ui.painter().circle(centre, radius, accent, ring);
        focus_ring(ui, &response, size("radius-small"));
        name(ui, &response, self.name);
        response
    }
}

/// How many steps up the arrow keys egui leaves alone move a slider with the focus: Up and Down
/// for one lying across, Right and Left for one standing upright. The slider keeps all four
/// arrows, so none of them moves the focus off it.
fn other_arrows(ui: &Ui, response: &Response, vertical: bool) -> isize {
    if !response.has_focus() {
        return 0;
    }
    let filter = EventFilter {
        horizontal_arrows: true,
        vertical_arrows: true,
        ..EventFilter::default()
    };
    ui.memory_mut(|memory| memory.set_focus_lock_filter(response.id, filter));
    let (up, down) = match vertical {
        true => (Key::ArrowRight, Key::ArrowLeft),
        false => (Key::ArrowUp, Key::ArrowDown),
    };
    let presses = |key| ui.input_mut(|input| input.count_and_consume_key(Modifiers::NONE, key));
    presses(up) as isize - presses(down) as isize
}

/// A checkbox with `name` beside it. `changed()` says the person switched it.
pub fn checkbox(ui: &mut Ui, name: &str, on: &mut bool) -> Response {
    let before = marked(ui, *on);
    let label = RichText::new(name).color(color(ui, "text"));
    let response = ui.checkbox(on, label);
    restore(ui, before);
    response
}

/// A radio button with `name` beside it, filled while `chosen`. `clicked()` says the person
/// chose it.
pub fn radio(ui: &mut Ui, name: &str, chosen: bool) -> Response {
    let before = marked(ui, chosen);
    let label = RichText::new(name).color(color(ui, "text"));
    let response = ui.radio(chosen, label);
    restore(ui, before);
    response
}

/// The look of a checkbox or a radio button: an edged box, filled with the accent while `on`.
fn marked(ui: &mut Ui, on: bool) -> Widgets {
    let before = input_look(ui);
    let text = color(ui, "text");
    let (fill, mark) = (color(ui, "accent-fill"), color(ui, "accent-fill-text"));
    let widgets = &mut ui.visuals_mut().widgets;
    for state in [
        &mut widgets.inactive,
        &mut widgets.hovered,
        &mut widgets.active,
    ] {
        state.fg_stroke = Stroke::new(2.0, if on { mark } else { text });
        if on {
            state.bg_fill = fill;
            state.bg_stroke = Stroke::new(1.0, fill);
        }
    }
    before
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ui::testing::{Window, find};
    use egui::accesskit::{Action, Role};

    #[test]
    fn a_number_field_is_a_spin_button_that_up_and_down_step() {
        let window = Window::new();
        let mut value = 10.0;
        let mut show = |ui: &mut Ui| {
            Number::new("Threshold", &mut value, -60.0..=12.0)
                .step(0.5)
                .unit("dB")
                .show(ui);
        };
        let seen = window.act(Action::Focus, (Role::SpinButton, "Threshold"), &mut show);
        assert_eq!(find(&seen, Role::SpinButton, "Threshold").value, Some(10.0));
        window.press(Key::ArrowUp, &mut show);
        let seen = window.press(Key::ArrowUp, &mut show);
        assert_eq!(find(&seen, Role::SpinButton, "Threshold").value, Some(11.0));
        for _ in 0..5 {
            window.press(Key::ArrowUp, &mut show);
        }
        window.press(Key::ArrowDown, &mut show);
        assert_eq!(value, 11.5, "it stays inside its range");
    }

    #[test]
    fn a_number_field_takes_a_typed_value() {
        let window = Window::new();
        let mut value = 3.0;
        let mut show = |ui: &mut Ui| {
            Number::new("Channels", &mut value, 1.0..=8.0).show(ui);
        };
        window.act(Action::Focus, (Role::SpinButton, "Channels"), &mut show);
        let typed = egui::Event::Text("6".to_owned());
        let select_all = egui::Event::Key {
            key: Key::A,
            physical_key: None,
            pressed: true,
            repeat: false,
            modifiers: egui::Modifiers::COMMAND,
        };
        window.frame(vec![select_all, typed], &mut show);
        window.press(Key::Enter, &mut show);
        assert_eq!(value, 6.0);
    }

    #[test]
    fn a_slider_is_stepped_with_the_right_arrow() {
        let window = Window::new();
        let mut value = 1.0;
        let mut changed = 0;
        let mut show = |ui: &mut Ui| {
            let slider = Slider::new("Playback speed", &mut value, 0.25..=4.0).step(0.25);
            changed += usize::from(slider.show(ui).changed());
        };
        window.act(Action::Focus, (Role::Slider, "Playback speed"), &mut show);
        let seen = window.press(Key::ArrowRight, &mut show);
        assert_eq!(
            find(&seen, Role::Slider, "Playback speed").value,
            Some(1.25)
        );
        assert_eq!(changed, 1);
    }

    #[test]
    fn a_slider_answers_to_all_four_arrows_whichever_way_it_lies() {
        for upright in [false, true] {
            let window = Window::new();
            let mut value = 0.0;
            let mut show = |ui: &mut Ui| {
                let slider = Slider::new("Gain", &mut value, -36.0..=36.0).step(1.0);
                match upright {
                    true => slider.vertical().length(120.0).show(ui),
                    false => slider.show(ui),
                };
            };
            window.act(Action::Focus, (Role::Slider, "Gain"), &mut show);
            for key in [Key::ArrowRight, Key::ArrowUp, Key::ArrowUp, Key::ArrowLeft] {
                window.press(key, &mut show);
            }
            let seen = window.press(Key::ArrowDown, &mut show);
            assert_eq!(find(&seen, Role::Slider, "Gain").value, Some(1.0));
        }
    }

    #[test]
    fn a_text_field_takes_the_width_it_is_given_and_shows_its_hint() {
        let window = Window::new();
        let mut text = String::new();
        let mut width = 0.0;
        let seen = window.show(|ui| {
            let field = TextField::new("Search", &mut text)
                .width(90.0)
                .hint("Search");
            width = field.show(ui).rect.width();
        });
        find(&seen, Role::TextInput, "Search");
        assert_eq!(width, 90.0);
    }

    #[test]
    fn a_text_field_a_checkbox_and_a_radio_button_are_named() {
        let window = Window::new();
        let (mut title, mut trim) = (String::from("Song"), false);
        let mut chosen = 0;
        let mut show = |ui: &mut Ui| {
            text_field(ui, "Title", &mut title);
            checkbox(ui, "Trim blank space", &mut trim);
            for (index, rate) in ["44100 Hz", "48000 Hz"].into_iter().enumerate() {
                if radio(ui, rate, chosen == index).clicked() {
                    chosen = index;
                }
            }
        };
        let seen = window.show(&mut show);
        find(&seen, Role::TextInput, "Title");
        assert_eq!(
            find(&seen, Role::CheckBox, "Trim blank space").pressed,
            Some(false)
        );
        let seen = window.act(
            Action::Click,
            (Role::CheckBox, "Trim blank space"),
            &mut show,
        );
        assert_eq!(
            find(&seen, Role::CheckBox, "Trim blank space").pressed,
            Some(true)
        );
        window.act(Action::Click, (Role::RadioButton, "48000 Hz"), &mut show);
        assert!(trim);
        assert_eq!(chosen, 1);
    }
}
