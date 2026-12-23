//! The Preferences dialog: the tabs of its pages down its side, the chosen page's settings beside
//! them, and OK, which keeps the changes on every page, and Cancel, which drops them. Language, on
//! the Interface page, shows the editor in the language chosen at once.

use super::shortcuts_page::{self, SHORTCUTS, ShortcutsPage, shortcuts_page};
use crate::model::agents::{AGENTS_OFFERED, agents_allowed};
use crate::model::devices::{CHANNELS, Devices};
use crate::model::field::{Field, Kind, set};
use crate::model::preferences::{PAGES, PROJECT_RATE, Page};
use crate::model::{project::Project, session::Request, shortcuts::Shortcuts};
use crate::shared::chosen_files::picked_file;
use crate::shared::field_controls::field_control;
use crate::shared::json::Json;
use crate::shared::preferences_page::{open_preferences, take_asked};
use crate::shared::text::translate;
use eframe::egui::{Context, Id, Key, KeyboardShortcut, Modifiers, Ui};
use openware_native::files::{self, Ask};
use openware_native::text::{self, t, t_with};
use openware_native::ui::{self, Choice, Form};

const TITLE: &str = "Preferences";

/// The most settings a page sets in one column.
const COLUMN_ROWS: usize = 11;

/// The space between a page's two columns of settings.
const COLUMN_GAP: &str = "space-6";

/// The most tabs a row of the page tabs holds, so that a row fits the smallest window.
const TABS_PER_ROW: usize = 6;

/// The checkbox that lets AI agents use the open window, on the Interface page.
const AGENTS_SWITCH: &str = "Let AI agents use this window";

/// Edit > Preferences opens the dialog.
const KEYS: KeyboardShortcut = KeyboardShortcut::new(Modifiers::COMMAND, Key::P);

/// What the dialog shows while it is open: the page chosen, the value of each setting on every
/// page with the project rate, the devices of the Audio Settings page and the Shortcuts page.
#[derive(Clone)]
struct Editing {
    page: usize,
    values: Json,
    devices: Chosen,
    /// Let AI agents use this window, on the Interface page.
    agents: bool,
    shortcuts: ShortcutsPage,
    /// The code of the language chosen on the Interface page this frame, if one was.
    language: Option<String>,
}

/// The playback and recording devices and the recording channels the Audio Settings page shows.
#[derive(Clone)]
struct Chosen {
    playback: Option<String>,
    recording: Option<String>,
    channels: usize,
}

impl Chosen {
    fn of(devices: &Devices) -> Chosen {
        Chosen {
            playback: devices.playback.clone(),
            recording: devices.recording.clone(),
            channels: devices.channels,
        }
    }
}

/// How the dialog was left this frame, if it was.
#[derive(PartialEq)]
enum Outcome {
    Open,
    Kept,
    Dropped,
}

fn editing_id() -> Id {
    Id::unique(TITLE)
}

/// The page shown last, which Edit > Preferences opens on again.
fn last_page_id() -> Id {
    Id::unique("Preferences page")
}

/// Edit > Preferences, which opens the dialog on the page shown last.
pub fn preferences_item(ui: &mut Ui) {
    if ui::menu_item(ui, &translate(TITLE), Some(&KEYS)).clicked() {
        open_preferences(ui.ctx(), None);
    }
}

/// Ctrl+P, which opens the dialog as Edit > Preferences does.
pub fn preferences_key(ui: &Ui) {
    if ui.input_mut(|input| input.consume_shortcut(&KEYS)) {
        open_preferences(ui.ctx(), None);
    }
}

/// Whether the dialog is open.
pub fn preferences_open(ui: &Ui) -> bool {
    ui.data(|data| data.get_temp::<Editing>(editing_id()).is_some())
}

/// The dialog over the main window while it is open, with the settings of `project`, the
/// `devices` of Audio Setup and the keyboard `shortcuts`; the commands OK runs, and the command
/// of a language chosen, which runs at once.
pub fn preferences_dialog(
    ui: &Ui,
    project: &Project,
    devices: &Devices,
    shortcuts: &Shortcuts,
) -> Vec<Request> {
    if let Some(page) = take_asked(ui.ctx()) {
        let mut editing = opened(ui.ctx(), page, project, devices);
        editing.shortcuts = ShortcutsPage::new(shortcuts);
        ui.data_mut(|data| data.insert_temp(editing_id(), editing));
    }
    let Some(mut editing) = ui.data(|data| data.get_temp::<Editing>(editing_id())) else {
        return Vec::new();
    };
    let title = translate(TITLE);
    let shown = ui::dialog(ui.ctx(), &title, |ui| contents(ui, &mut editing, devices));
    let outcome = match shown.dismissed {
        true => Outcome::Dropped,
        false => shown.inner,
    };
    let mut requests: Vec<Request> = editing.language.take().map(language).into_iter().collect();
    ui.data_mut(|data| data.insert_temp(last_page_id(), editing.page));
    if outcome == Outcome::Open {
        ui.data_mut(|data| data.insert_temp(editing_id(), editing));
        return requests;
    }
    ui.data_mut(|data| data.remove::<Editing>(editing_id()));
    give_up_dialogs();
    if outcome == Outcome::Kept {
        requests.extend(kept(&editing, devices));
    }
    requests
}

/// Gives up the file dialogs the pages asked for, as the dialog closes.
fn give_up_dialogs() {
    let browsing = PAGES.iter().filter(|page| page.browses());
    let folders = browsing.flat_map(|page| page.fields);
    folders.for_each(|field| files::give_up(field.arg));
    shortcuts_page::give_up();
}

/// The command that shows the editor in the language `code`, as Language does.
fn language(code: String) -> Request {
    let args = Json::object([("language", code.as_str().into())]);
    ("preferences.language", args)
}

/// The dialog as it opens on the page named `page`, or on the page shown last, with the settings
/// as they are now.
fn opened(context: &Context, page: Option<&str>, project: &Project, devices: &Devices) -> Editing {
    let named = page.and_then(|page| PAGES.iter().position(|each| each.name == page));
    let last = context.data(|data| data.get_temp::<usize>(last_page_id()));
    let mut values = project.preferences.values().clone();
    set(
        &mut values,
        PROJECT_RATE.arg,
        Json::Number(project.rate.into()),
    );
    Editing {
        page: named.or(last).unwrap_or_default(),
        values,
        devices: Chosen::of(devices),
        agents: agents_allowed(),
        shortcuts: ShortcutsPage::new(&Shortcuts::default()),
        language: None,
    }
}

/// The commands OK runs: it keeps the settings of every page, chooses the devices changed, and
/// makes the changes of the Shortcuts page in turn.
fn kept(editing: &Editing, devices: &Devices) -> Vec<Request> {
    let chosen = &editing.devices;
    let channels = Json::object([("channels", Json::Number(chosen.channels as f64))]);
    let changed_channels = chosen.channels != devices.channels;
    let devices = [
        device_request(
            &chosen.playback,
            &devices.playback,
            "devices.playback-device",
        ),
        device_request(
            &chosen.recording,
            &devices.recording,
            "devices.recording-device",
        ),
        changed_channels.then_some(("devices.recording-channels", channels)),
    ];
    let settings = ("preferences.set", editing.values.clone());
    let switched = editing.agents != agents_allowed();
    let agents = switched.then(|| {
        (
            "agents.allow",
            Json::object([("on", Json::Bool(editing.agents))]),
        )
    });
    let shortcuts = editing.shortcuts.changes().iter().cloned();
    [settings]
        .into_iter()
        .chain(devices.into_iter().flatten())
        .chain(agents)
        .chain(shortcuts)
        .collect()
}

/// The command that chooses the device `chosen` for `command`, unless it is the `current` one.
fn device_request(
    chosen: &Option<String>,
    current: &Option<String>,
    command: &'static str,
) -> Option<Request> {
    let device = chosen.as_deref().filter(|_| chosen != current)?;
    Some((command, Json::object([("device", device.into())])))
}

fn contents(ui: &mut Ui, editing: &mut Editing, devices: &Devices) -> Outcome {
    page_tabs(ui, editing);
    panel(ui, editing, devices);
    match ui::dialog_buttons(ui, &t("OK"), true) {
        Some(Choice::Apply) => Outcome::Kept,
        Some(Choice::Cancel) => Outcome::Dropped,
        None => Outcome::Open,
    }
}

/// The tabs of the pages in rows of TABS_PER_ROW, the first named Pages and the next More pages,
/// so that the dialog fits the smallest window with every tab in view.
fn page_tabs(ui: &mut Ui, editing: &mut Editing) {
    let names = PAGES.map(|page| translate(page.name));
    let names = names.each_ref().map(String::as_str);
    for (row, tabs) in names.chunks(TABS_PER_ROW).enumerate() {
        let first = row * TABS_PER_ROW;
        let chosen = editing
            .page
            .checked_sub(first)
            .filter(|at| *at < tabs.len());
        let name = if row == 0 {
            t("Pages")
        } else {
            t("More pages")
        };
        if let Some(tab) = ui::tabs(ui, &name, tabs, chosen.unwrap_or(tabs.len())) {
            editing.page = first + tab;
        }
    }
}

/// The tabpanel of the page chosen, named after it, with a row for each of its settings. A page
/// of more than COLUMN_ROWS settings sets its second half in a column beside the first, so that
/// the dialog fits the smallest window.
fn panel(ui: &mut Ui, editing: &mut Editing, devices: &Devices) {
    let page = &PAGES[editing.page];
    let name = translate(page.name);
    if page.name == SHORTCUTS {
        ui::tab_panel(ui, &name, |ui| shortcuts_page(ui, &mut editing.shortcuts));
        return;
    }
    let (first, second) = page.fields.split_at(first_column(page.fields.len()));
    ui::tab_panel(ui, &name, |ui| {
        ui.horizontal_top(|ui| {
            ui::form(ui, &name, |form| {
                first_column_rows(form, (page, first), editing, devices);
            });
            second_column(ui, (page, second), editing);
        });
    });
}

/// The rows of the first column of `page`: Audio Setup's devices and the project rate on the
/// Audio Settings page, then the settings `fields`, then Language and the switch for AI agents
/// on the Interface page.
fn first_column_rows(
    form: &mut Form,
    (page, fields): (&Page, &[Field]),
    editing: &mut Editing,
    devices: &Devices,
) {
    if page.shows_devices() {
        device_rows(form, &mut editing.devices, devices);
        setting_row(form, &PROJECT_RATE, &mut editing.values, false);
    }
    setting_rows(form, fields, editing, page.browses());
    if page.shows_agents_switch() {
        language_row(form, editing);
        if AGENTS_OFFERED {
            form.row("", |ui| {
                ui::checkbox(ui, &translate(AGENTS_SWITCH), &mut editing.agents)
            });
        }
    }
}

/// Language: each of Openware's languages by its own name. Choosing one shows the editor in it
/// at once, without OK, and keeps its code for the command that records the choice.
fn language_row(form: &mut Form, editing: &mut Editing) {
    let name = t("Language");
    if form.row(&name, |ui| ui::language_dropdown(ui, &name)) {
        editing.language = Some(text::language());
    }
}

/// How many of a page's `count` settings its first column holds.
fn first_column(count: usize) -> usize {
    match count > COLUMN_ROWS {
        true => count / 2,
        false => count,
    }
}

/// The column of the settings `fields` of `page` beside its first, unless there are none.
fn second_column(ui: &mut Ui, (page, fields): (&Page, &[Field]), editing: &mut Editing) {
    if fields.is_empty() {
        return;
    }
    ui.add_space(ui::size(COLUMN_GAP));
    let name = t_with("{name} continued", &[("name", &translate(page.name))]);
    ui::form(ui, &name, |form| {
        setting_rows(form, fields, editing, page.browses())
    });
}

/// The rows of the settings `fields`, as setting_row lays out each.
fn setting_rows(form: &mut Form, fields: &[Field], editing: &mut Editing, browse: bool) {
    for field in fields {
        setting_row(form, field, &mut editing.values, browse);
    }
}

/// The row of the setting `field`: its label, unless it is a checkbox, then its control, with a
/// Browse button beside a folder when `browse` is true. A folder is disabled where
/// there are none to choose, as in a browser. What is typed or chosen goes into `values`.
fn setting_row(form: &mut Form, field: &Field, values: &mut Json, browse: bool) {
    let switch = matches!(field.kind, Kind::Switch);
    let label = if switch {
        String::new()
    } else {
        translate(field.label)
    };
    form.row(&label, |ui| {
        if browse && !files::HAS_FOLDERS {
            ui.disable();
        }
        let typed = field_control(ui, field, values);
        let chosen = browse.then(|| browse_button(ui, field)).flatten();
        if let Some(value) = typed.or(chosen) {
            set(values, field.arg, value);
        }
    });
}

/// The Browse button beside a folder: the folder chosen in the system's dialog, once one is.
/// The dialog is kept under the setting's argument.
fn browse_button(ui: &mut Ui, field: &Field) -> Option<Json> {
    if ui::button(ui, &t("Browse")).clicked() {
        let ask = Ask::new(translate(field.label));
        files::ask(field.arg, files::folder(&ask));
    }
    let folder = picked_file(field.arg)?;
    Some(folder.to_string_lossy().as_ref().into())
}

/// Audio Setup's Host, Playback device, Recording device and Recording channels.
fn device_rows(form: &mut Form, chosen: &mut Chosen, devices: &Devices) {
    let host = std::slice::from_ref(&devices.host);
    list_row(form, &t("Host"), host, Some(&devices.host));
    let found = &devices.found;
    let playback = list_row(
        form,
        &t("Playback device"),
        &found.playback,
        chosen.playback.as_ref(),
    );
    let recording = list_row(
        form,
        &t("Recording device"),
        &found.recording,
        chosen.recording.as_ref(),
    );
    chosen.playback = playback.or(chosen.playback.take());
    chosen.recording = recording.or(chosen.recording.take());
    let names = CHANNELS.map(|(name, _)| translate(name));
    let names = names.each_ref().map(String::as_str);
    let at = CHANNELS
        .iter()
        .position(|(_, count)| *count == chosen.channels);
    let name = t("Recording channels");
    let picked = form.dropdown(&name, &names, at.unwrap_or_default());
    if let Some(index) = picked {
        chosen.channels = CHANNELS[index].1;
    }
}

/// A row of a combobox named `name` of the names `listed`, showing `current`; the name chosen, if
/// one was.
fn list_row(
    form: &mut Form,
    name: &str,
    listed: &[String],
    current: Option<&String>,
) -> Option<String> {
    let names: Vec<&str> = listed.iter().map(String::as_str).collect();
    let at = listed.iter().position(|each| Some(each) == current);
    let chosen = form.dropdown(name, &names, at.unwrap_or_default());
    chosen.map(|index| listed[index].clone())
}
