//! Transport > Transport Options' recording items, and the Sound Activated Record dialog that Set
//! sound activation level opens.

use crate::model::field::set;
use crate::model::preferences::{ACTIVATION_LEVEL, Preferences};
use crate::model::preferences::{HEAR_OTHER_TRACKS, INPUT_MONITORING, SOUND_ACTIVATED};
use crate::model::{project::Project, session::Request};
use crate::shared::field_controls::field_control;
use crate::shared::json::Json;
use crate::shared::text::translate;
use crate::shared::value_dialog::value_dialog;
use eframe::egui::{Context, Id, Ui};
use openware_native::text::t;
use openware_native::ui;

const TITLE: &str = "Sound Activated Record";

/// A switch of Transport Options: its name, the setting of the Recording page it shows, and the
/// command that changes the setting with the arg the command takes.
struct Switch {
    name: &'static str,
    setting: &'static str,
    command: &'static str,
    arg: &'static str,
}

const SWITCHES: [Switch; 3] = [
    Switch {
        name: "Enable sound activated recording",
        setting: SOUND_ACTIVATED,
        command: "preferences.set",
        arg: SOUND_ACTIVATED,
    },
    Switch {
        name: "Hear other tracks during recording",
        setting: HEAR_OTHER_TRACKS,
        command: "transport.hear-other-tracks",
        arg: "on",
    },
    Switch {
        name: "Enable audible input monitoring",
        setting: INPUT_MONITORING,
        command: "preferences.set",
        arg: INPUT_MONITORING,
    },
];

fn dialog_id() -> Id {
    Id::unique(TITLE)
}

/// Transport > Transport Options' items before Continuous scrolling: Set sound activation level,
/// which opens the Sound Activated Record dialog, then the switches, checked while their setting
/// is on; adds the command a switch runs to `requests`.
pub fn recording_options_items(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    let preferences = &project.preferences;
    if ui::menu_item(ui, &t("Set sound activation level"), None).clicked() {
        open_dialog(ui.ctx(), preferences);
    }
    for switch in &SWITCHES {
        let on = preferences.checked(switch.setting);
        if ui::check_item(ui, &translate(switch.name), on, None).clicked() {
            let args = Json::object([(switch.arg, Json::Bool(!on))]);
            requests.push((switch.command, args));
        }
    }
}

/// Opens the Sound Activated Record dialog on the Sound activation level of `preferences`.
fn open_dialog(context: &Context, preferences: &Preferences) {
    let level = preferences.number(ACTIVATION_LEVEL.arg);
    let values = Json::object([(ACTIVATION_LEVEL.arg, Json::Number(level))]);
    context.data_mut(|data| data.insert_temp(dialog_id(), values));
}

/// Whether the Sound Activated Record dialog is open.
pub fn setting_level(context: &Context) -> bool {
    context.data(|data| data.get_temp::<Json>(dialog_id()).is_some())
}

/// The Sound Activated Record dialog while it is open: the Sound activation level slider beside
/// its spinbutton, then Cancel and OK; the command OK runs, which keeps the level.
pub fn sound_activation_dialog(ui: &Ui) -> Option<Request> {
    let kept = value_dialog(ui, (dialog_id(), TITLE), level_row)?;
    Some(("preferences.set", kept))
}

/// The row of the Sound activation level, which puts what is typed or dragged into `values`;
/// Enter keeps nothing on its own.
fn level_row(ui: &mut Ui, values: &mut Json) -> bool {
    let label = translate(ACTIVATION_LEVEL.label);
    ui::form(ui, &translate(TITLE), |form| {
        form.row(&label, |ui| {
            let typed = field_control(ui, &ACTIVATION_LEVEL, values);
            if let Some(level) = typed {
                set(values, ACTIVATION_LEVEL.arg, level);
            }
        });
    });
    false
}
