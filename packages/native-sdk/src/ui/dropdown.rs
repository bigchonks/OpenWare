//! The dropdown: a combobox that shows the option chosen and opens a list of the others.

use super::field::{input_look, restore};
use super::theme::size;
use egui::accesskit::Role;
use egui::{ComboBox, EventFilter, Id, Key, Modifiers, Ui};

/// The dropdown that chooses the language the program is shown in, named `name`, such as
/// Language: each of the suite's languages by its own name. Choosing one shows the program in it
/// from the next frame on and keeps the choice (`text::set_language`). Returns whether the
/// person chose one in this frame.
pub fn language_dropdown(ui: &mut Ui, name: &str) -> bool {
    let languages = crate::text::languages();
    let names: Vec<&str> = languages.iter().map(|each| each.name.as_str()).collect();
    let shown = crate::text::shown();
    let chosen = languages.iter().position(|each| each.code == shown.code);
    let picked = dropdown(ui, name, &names, chosen.unwrap_or(0));
    let code = picked
        .and_then(|index| languages.get(index))
        .map(|each| each.code.as_str());
    code.is_some_and(|code| crate::text::set_language(code).is_ok())
}

/// A dropdown named `name` of `options`, showing the one at `chosen`. Returns the index of the
/// option the person chooses, in the frame they choose it.
///
/// Closed, with the focus on it, Up and Down choose the option above or below. A click, Space or
/// Enter opens it; open, Up and Down move through the options, Enter chooses and Escape closes.
pub fn dropdown(ui: &mut Ui, name: &str, options: &[&str], chosen: usize) -> Option<usize> {
    let shown = options.get(chosen).copied().unwrap_or_default();
    let mut picked = None;
    let before = input_look(ui);
    let combo = ComboBox::from_id_salt(name)
        .selected_text(shown)
        .height(size("control-height") * 8.0);
    let response = combo.show_ui(ui, |ui| {
        let at = highlighted(ui, name, (chosen, options.len()), &mut picked);
        for (index, option) in options.iter().enumerate() {
            let row = ui.selectable_label(index == at, *option);
            ui.ctx().accesskit_node_builder(row.id, |node| {
                node.set_role(Role::ListBoxOption);
                node.set_label(*option);
                node.set_selected(index == chosen);
            });
            if row.clicked() {
                picked = Some(index);
                ui.close();
            }
        }
    });
    restore(ui, before);
    let (button, open) = (response.response, response.inner.is_some());
    // While it is closed the arrows are its own, so they do not move the focus away.
    let filter = EventFilter {
        vertical_arrows: !open,
        ..EventFilter::default()
    };
    ui.memory_mut(|memory| memory.set_focus_lock_filter(button.id, filter));
    if button.has_focus() && !open {
        let step = arrows(ui);
        let last = options.len().saturating_sub(1);
        let next = chosen.saturating_add_signed(step).min(last);
        picked = picked.or((step != 0 && next != chosen).then_some(next));
    }
    ui.ctx().accesskit_node_builder(button.id, |node| {
        node.set_label(name);
        node.set_value(shown);
    });
    picked
}

/// How many options down the arrow keys pressed in this frame move, which uses them up.
fn arrows(ui: &Ui) -> isize {
    let presses = |key| ui.input_mut(|input| input.count_and_consume_key(Modifiers::NONE, key));
    presses(Key::ArrowDown) as isize - presses(Key::ArrowUp) as isize
}

/// The option of the open list that Up and Down have moved to from `chosen`, of `count`. Enter
/// chooses it and closes the list.
fn highlighted(
    ui: &Ui,
    name: &str,
    (chosen, count): (usize, usize),
    picked: &mut Option<usize>,
) -> usize {
    let id = Id::unique(("dropdown", name, chosen));
    let at = ui.data(|data| data.get_temp(id)).unwrap_or(chosen);
    let at = at
        .saturating_add_signed(arrows(ui))
        .min(count.saturating_sub(1));
    ui.data_mut(|data| data.insert_temp(id, at));
    if ui.input_mut(|input| input.consume_key(Modifiers::NONE, Key::Enter)) {
        *picked = Some(at);
        ui.data_mut(|data| data.remove::<usize>(id));
        ui.close();
    }
    at
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ui::testing::{Window, find};
    use egui::accesskit::Action;

    const FORMATS: [&str; 4] = ["WAV", "FLAC", "MP3", "Ogg Vorbis"];

    #[test]
    fn opened_it_lists_its_options_and_down_then_enter_chooses_the_next() {
        let window = Window::new();
        let mut chosen = 1;
        let mut show = |ui: &mut Ui| {
            if let Some(picked) = dropdown(ui, "Format", &FORMATS, chosen) {
                chosen = picked;
            }
        };
        let closed = window.show(&mut show);
        find(&closed, Role::ComboBox, "Format");
        let open = window.act(Action::Click, (Role::ComboBox, "Format"), &mut show);
        for format in FORMATS {
            find(&open, Role::ListBoxOption, format);
        }
        window.press(Key::ArrowDown, &mut show);
        let after = window.press(Key::Enter, &mut show);
        assert_eq!(chosen, 2);
        assert!(
            !after
                .iter()
                .any(|control| control.role == Role::ListBoxOption)
        );
    }

    #[test]
    fn closed_with_the_focus_the_arrows_choose_without_opening() {
        let window = Window::new();
        let chosen = std::cell::Cell::new(0);
        let mut show = |ui: &mut Ui| {
            if let Some(picked) = dropdown(ui, "Format", &FORMATS, chosen.get()) {
                chosen.set(picked);
            }
        };
        window.act(Action::Focus, (Role::ComboBox, "Format"), &mut show);
        window.press(Key::ArrowDown, &mut show);
        window.press(Key::ArrowDown, &mut show);
        window.press(Key::ArrowUp, &mut show);
        assert_eq!(chosen.get(), 1);
        window.press(Key::ArrowUp, &mut show);
        window.press(Key::ArrowUp, &mut show);
        assert_eq!(chosen.get(), 0, "it stops at the first option");
    }

    #[test]
    fn an_option_is_chosen_with_a_click() {
        let window = Window::new();
        let mut chosen = 0;
        let mut show = |ui: &mut Ui| {
            if let Some(picked) = dropdown(ui, "Format", &FORMATS, chosen) {
                chosen = picked;
            }
        };
        window.act(Action::Click, (Role::ComboBox, "Format"), &mut show);
        window.act(
            Action::Click,
            (Role::ListBoxOption, "Ogg Vorbis"),
            &mut show,
        );
        assert_eq!(chosen, 3);
    }
}
