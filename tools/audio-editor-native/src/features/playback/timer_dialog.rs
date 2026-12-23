//! Timer Recording dialogs.

use super::timer::{audio_file, keep_in_step, project_file};
use crate::model::{project::Project, session::Request, timer::Timer};
use crate::shared::chosen_files::picked_file;
use crate::shared::date_time::{date_time, now, parse_date_time};
use crate::shared::json::Json;
use crate::shared::text::translate;
use crate::shared::time::{format_time, parse_time};
use eframe::egui::{Id, Key, KeyboardShortcut, Modifiers, Ui, ViewportCommand};
use openware_native::app::CAN_CLOSE;
use openware_native::files::{self, Ask};
use openware_native::text::{t, t_with};
use openware_native::ui::{self, Choice, Form};
use std::path::Path;

/// How wide a field of a date and time is.
const DATE_TIME_WIDTH: f32 = 160.0;

const TIMER_KEYS: KeyboardShortcut = KeyboardShortcut::new(Modifiers::SHIFT, Key::T);

const TIMES: [&str; 3] = ["Start Date and Time", "End Date and Time", "Duration"];

/// Each automatic file: its checkbox, its dialog's title, the name it suggests, and the name the
/// dialog is kept under.
const AUTOMATIC: [(&str, &str, &str, &str); 2] = [
    (
        "Enable Automatic Save",
        "Save Project As",
        "recording.audioproj",
        "timer.save",
    ),
    (
        "Enable Automatic Export",
        "Export Audio",
        "recording.wav",
        "timer.export",
    ),
];

/// Dialog fields.
#[derive(Clone, Default)]
struct Planning {
    times: [String; 3],
    files: [Option<String>; 2],
    enabled: [bool; 2],
    exit: bool,
}

/// Follow-up saves and exit.
#[derive(Clone, Default)]
struct Afterwards {
    files: Vec<(String, Json)>,
    exit: bool,
}

fn planning_id() -> Id {
    Id::unique("timer recording")
}

/// Transport > Recording > Timer Record.
pub fn timer_item(ui: &mut Ui, project: &Project) {
    let item = ui.add_enabled_ui(idle(project), |ui| {
        ui::menu_item(ui, &t("Timer Record"), Some(&TIMER_KEYS))
    });
    if item.inner.clicked() {
        open_planning(ui);
    }
}

/// Shift+T opens it when idle.
pub(super) fn timer_key(ui: &Ui, project: &Project) {
    if idle(project) && ui.input_mut(|input| input.consume_shortcut(&TIMER_KEYS)) {
        open_planning(ui);
    }
}

fn idle(project: &Project) -> bool {
    !project.transport.playing() && !counting(project)
}

/// Timer recording under way.
fn counting(project: &Project) -> bool {
    project.timer.as_ref().and_then(Timer::phase).is_some()
}

/// Whether a dialog is open.
pub fn timer_open(ui: &Ui, project: &Project) -> bool {
    let planning = ui.data(|data| data.get_temp::<Planning>(planning_id()));
    planning.is_some() || counting(project)
}

/// Opens planning: now, for a minute.
fn open_planning(ui: &Ui) {
    let start = now().floor();
    let planning = Planning {
        times: [date_time(start), date_time(start + 60.0), format_time(60.0)],
        ..Planning::default()
    };
    ui.data_mut(|data| data.insert_temp(planning_id(), planning));
}

/// Shows the dialogs; queues commands.
pub fn timer_dialogs(ui: &Ui, project: &Project, requests: &mut Vec<Request>) {
    requests.extend(planning_dialog(ui));
    let id = planning_id().with("afterwards");
    let Some(timer) = project.timer.as_ref() else {
        ui.data_mut(|data| data.remove::<Afterwards>(id));
        return;
    };
    if counting(project) {
        requests.extend(progress_dialog(ui, timer));
        return;
    }
    let Some(after) = ui.data_mut(|data| data.remove_temp::<Afterwards>(id)) else {
        return;
    };
    for (path, options) in after.files {
        let args = Json::object([("path", path.as_str().into()), ("options", options)]);
        requests.push(("save", args));
    }
    if after.exit {
        ui.ctx().send_viewport_cmd(ViewportCommand::Close);
    }
}

/// OK sets it; Cancel or Escape closes.
fn planning_dialog(ui: &Ui) -> Option<Request> {
    let id = planning_id();
    let mut planning = ui.data(|data| data.get_temp::<Planning>(id))?;
    let title = t("Timer Recording");
    let shown = ui::dialog(ui.ctx(), &title, |ui| {
        ui::form(ui, &title, |form| {
            times(form, &mut planning.times);
            if CAN_CLOSE {
                planning.exit = after_recording(form, planning.exit);
            }
        });
        automatic(ui, &mut planning);
        let plan = plan(&planning);
        let choice = ui::dialog_buttons(ui, &t("OK"), plan.is_some());
        let ok = choice == Some(Choice::Apply);
        (plan.filter(|_| ok), choice == Some(Choice::Cancel))
    });
    let closing = shown.dismissed;
    let (plan, cancel) = shown.inner;
    if plan.is_none() && !cancel && !closing {
        ui.data_mut(|data| data.insert_temp(id, planning));
        return None;
    }
    ui.data_mut(|data| data.remove::<Planning>(id));
    AUTOMATIC
        .into_iter()
        .for_each(|(.., dialog)| files::give_up(dialog));
    let (args, after) = plan?;
    ui.data_mut(|data| data.insert_temp(id.with("afterwards"), after));
    Some(("transport.timer-record", args))
}

/// Time fields, kept in step.
fn times(form: &mut Form, times: &mut [String; 3]) {
    for (index, name) in TIMES.into_iter().enumerate() {
        let name = translate(name);
        let edit = form.row(&name, |ui| {
            ui::TextField::new(&name, &mut times[index])
                .width(DATE_TIME_WIDTH)
                .show(ui)
        });
        if edit.changed() {
            keep_in_step(times, index);
        }
    }
}

/// Save/export checkboxes and Select.
fn automatic(ui: &mut Ui, planning: &mut Planning) {
    for (index, (name, title, file, dialog)) in AUTOMATIC.into_iter().enumerate() {
        ui.horizontal(|ui| {
            ui::checkbox(ui, &translate(name), &mut planning.enabled[index]);
            if ui::button(ui, &t("Select")).clicked() {
                let ask = Ask::new(translate(title)).named(file);
                files::ask(dialog, files::save(&ask));
            }
            if let Some(path) = picked_file(dialog) {
                planning.files[index] = Some(path.to_string_lossy().into_owned());
            }
            ui.label(planning.files[index].as_deref().unwrap_or_default());
        });
    }
}

/// After Recording Completes; exit?
fn after_recording(form: &mut Form, exit: bool) -> bool {
    let options = [t("Do nothing"), t("Exit")];
    let options = options.each_ref().map(String::as_str);
    let chosen = form.dropdown(&t("After Recording Completes"), &options, usize::from(exit));
    chosen.map_or(exit, |chosen| chosen == 1)
}

/// Args and follow-ups, if times are valid.
fn plan(planning: &Planning) -> Option<(Json, Afterwards)> {
    let start = parse_date_time(&planning.times[0])?;
    let duration = parse_time(&planning.times[2]).filter(|d| *d > 0.0)?;
    let mut args = vec![
        ("start", Json::Number((start - now()).max(0.0))),
        ("duration", Json::Number(duration)),
    ];
    let mut files = Vec::new();
    if let Some((path, name)) = chosen(planning, 0) {
        args.push(("automaticSave", name.as_str().into()));
        files.push((path, project_file(&name)));
    }
    if let Some((path, name)) = chosen(planning, 1) {
        args.push(("automaticExport", audio_file(&name)));
        files.push((path, audio_file(&name)));
    }
    let exit = planning.exit;
    Some((Json::object(args), Afterwards { files, exit }))
}

/// Enabled save (0) or export (1) path, name.
fn chosen(planning: &Planning, index: usize) -> Option<(String, String)> {
    let path = planning.files[index]
        .clone()
        .filter(|_| planning.enabled[index])?;
    let name = Path::new(&path).file_name()?.to_string_lossy().into_owned();
    Some((path, name))
}

/// Progress: time left, Stop, Cancel/Escape.
fn progress_dialog(ui: &Ui, timer: &Timer) -> Option<Request> {
    let recorded = format_time(timer.duration - timer.left);
    let left = format_time(timer.left);
    let text = match timer.recording {
        true => t_with(
            "Recorded {recorded}, {left} left",
            &[("recorded", &recorded), ("left", &left)],
        ),
        false => t_with("Waiting to start: {left} left", &[("left", &left)]),
    };
    let shown = ui::dialog(ui.ctx(), &t("Timer Recording Progress"), |ui| {
        ui.label(&text);
        ui.horizontal(|ui| {
            let stop = ui::primary_button(ui, &t("Stop")).clicked();
            (stop, ui::button(ui, &t("Cancel")).clicked())
        })
        .inner
    });
    match shown.inner {
        (true, _) => Some(("timer.stop", Json::Null)),
        (_, cancel) if cancel || shown.dismissed => Some(("timer.cancel", Json::Null)),
        _ => None,
    }
}
