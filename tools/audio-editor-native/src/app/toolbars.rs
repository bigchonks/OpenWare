//! The toolbar row below the menu bar, the bottom row of toolbars and the status bar.

use super::{edit_menu::EDIT, menus::Item, menus::item, menus::key};
use crate::features::{devices, history, looping, play_at_speed, playback, remove_special};
use crate::features::{effects, selection, spectral_selection, zoom};
use crate::model::{project::Project, session::Request, session::Session, view::View};
use crate::shared::text::translate;
use crate::shared::tool_buttons::{ToolButton, tool_buttons};
use eframe::egui::{Key, Panel, Ui};
use openware_native::text::{t, t_with};
use openware_native::{icons, ui};

/// Extra > Tools: the tool keys.
pub(super) const TOOL_KEYS: [Item; 4] = [
    item("Selection Tool", "tool.selection", key(Key::F1)),
    item("Envelope Tool", "tool.envelope", key(Key::F2)),
    item("Draw Tool", "tool.draw", key(Key::F3)),
    item("Multi-Tool", "tool.multi", key(Key::F6)),
];

/// The status bar: what the transport is doing, then the project rate.
pub(super) fn status_bar(ui: &mut Ui, project: &Project) {
    Panel::bottom("status bar").show(ui, |ui| {
        let state = translate(project.transport.state.names().1);
        let values: [(&str, &dyn std::fmt::Display); 2] =
            [("state", &state), ("rate", &project.rate)];
        let text = t_with("{state} Project rate {rate} Hz", &values);
        ui::status(ui, &t("Status"), &text);
    });
}

/// The toolbar row below the menu bar.
pub(super) fn toolbar_row(ui: &mut Ui, session: &Session, requests: &mut Vec<Request>) {
    let project = &session.project;
    let (history, playing) = (&project.history, project.transport.playing());
    let view = &project.view;
    Panel::top("toolbar row").show(ui, |ui| {
        ui::toolbars(ui, |ui| {
            requests.extend(toolbar(ui, (view, "Transport"), |ui| {
                let pressed = playback::transport_toolbar(ui);
                let pressed = pressed.or(playback::record_button(ui));
                pressed.or(looping::looping_button(ui, project))
            }));
            requests.extend(toolbar(ui, (view, "Tools"), |ui| {
                selection::tools_toolbar(ui, &project.view)
            }));
            requests.extend(toolbar(ui, (view, "Edit"), |ui| {
                let removed = remove_special::edit_buttons(ui);
                let undo_redo = history::edit_buttons(ui, history);
                zoom::edit_toolbar(ui).or(undo_redo).or(removed)
            }));
            requests.extend(toolbar(ui, (view, "Cut/Copy/Paste"), cut_copy_paste));
            requests.extend(toolbar(ui, (view, "Audio Setup"), |ui| {
                devices::audio_setup(ui, &session.devices, playing)
            }));
            requests.extend(toolbar(ui, (view, "Playback Meter"), |ui| {
                devices::playback_meter(ui, project)
            }));
            requests.extend(toolbar(ui, (view, "Recording Meter"), |ui| {
                devices::recording_meter(ui, project, &session.devices)
            }));
        });
    });
    requests.extend(effects::realtime_panel(ui, project, &session.effects()));
}

/// The bottom row of toolbars, above the status bar.
pub(super) fn bottom_row(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    let view = &project.view;
    Panel::bottom("bottom toolbars").show(ui, |ui| {
        ui::toolbars(ui, |ui| {
            requests.extend(toolbar(ui, (view, "Time Signature"), |ui| {
                zoom::time_signature_toolbar(ui, project)
            }));
            requests.extend(toolbar(ui, (view, "Snapping"), |ui| {
                selection::snapping_toolbar(ui, project)
            }));
            toolbar(ui, (view, "Time"), |ui| {
                playback::audio_position(ui, project)
            });
            requests.extend(toolbar(ui, (view, "Selection"), |ui| {
                selection::toolbar(ui, project)
            }));
            requests.extend(toolbar(ui, (view, "Spectral Selection"), |ui| {
                spectral_selection::toolbar(ui, project)
            }));
            requests.extend(toolbar(ui, (view, "Play-at-Speed"), |ui| {
                play_at_speed::toolbar(ui, project)
            }));
        });
    });
}

/// The toolbar `name` of the controls `add` puts in a row, while `view` shows it; what `add` gives.
fn toolbar<R: Default>(
    ui: &mut Ui,
    (view, name): (&View, &str),
    add: impl FnOnce(&mut Ui) -> R,
) -> R {
    if !view.shows(name) {
        return R::default();
    }
    ui::toolbar(ui, &translate(name), add)
}

/// The Cut/Copy/Paste toolbar's icons, in the order of its items in the Edit menu.
const CUT_COPY_PASTE_ICONS: [char; 4] = [
    icons::SCISSORS,
    icons::COPY,
    icons::CLIPBOARD_PASTE,
    icons::TRASH_2,
];

/// Cut/Copy/Paste toolbar icon buttons (Cut, Copy, Paste, Delete); the one pressed.
fn cut_copy_paste(ui: &mut Ui) -> Option<Request> {
    let items = CUT_COPY_PASTE_ICONS.iter().zip(&EDIT[2..6]);
    let buttons: Vec<ToolButton> = items
        .map(|(icon, item)| (*icon, item.name, item.keys, item.command))
        .collect();
    tool_buttons(ui, &buttons)
}
