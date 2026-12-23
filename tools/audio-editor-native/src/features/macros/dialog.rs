//! The Macro Manager: the macros, the chosen one's steps, and the buttons that act on them;
//! the Macros Palette; and Tools > Apply Macro.

use super::macro_file::{self, ask_export, ask_import, exported, imported};
use super::select_command::{SelectCommand, command_name};
use crate::model::macros::{Macros, Step};
use crate::model::session::{Request, Session};
use crate::shared::chosen_files::{Asked, files_argument};
use crate::shared::json::Json;
use crate::shared::text::translate;
use eframe::egui::Ui;
use openware_native::files::{self, Ask, Picking};
use openware_native::text::t;
use openware_native::ui::{self, Choice, Notice};

const TITLE: &str = "Macro Manager";

const PALETTE: &str = "Macros Palette";

/// What New or Rename asks a name for, and the name typed so far.
enum Naming {
    New(String),
    Rename(String),
}

/// The Macro Manager and the Macros Palette, while open.
#[derive(Default)]
pub struct MacroManager {
    open: bool,
    palette: bool,
    /// The index of the macro chosen in Macros.
    chosen: usize,
    /// The chosen macro's name and its steps as edited, which Save saves.
    editing: Option<(String, Vec<Step>)>,
    /// The index of the step chosen in Steps.
    step: Option<usize>,
    naming: Option<Naming>,
    selecting: Option<SelectCommand>,
    /// The macro New made, which is chosen once it is saved.
    made: Option<String>,
    /// Why Import or Export failed, until the next try.
    problem: Option<String>,
    /// The dialog Files opens, with the index of the macro to run on the files chosen.
    files: Option<Asked<Json>>,
}

impl MacroManager {
    /// Tools > Macro Manager: opens it with the first macro chosen.
    pub fn open(&mut self) {
        *self = MacroManager {
            open: true,
            ..MacroManager::default()
        };
    }

    /// Tools > Apply Macro > Palette.
    pub fn open_palette(&mut self) {
        self.palette = true;
    }

    /// Whether it or the Palette is open over the main window.
    pub fn is_open(&self) -> bool {
        self.open || self.palette
    }

    /// Shows what is open, with the macros of `session`; the commands its buttons ask for.
    pub fn show(&mut self, ui: &Ui, session: &mut Session) -> Vec<Request> {
        let mut requests = Vec::new();
        if self.palette {
            requests.extend(self.palette_dialog(ui, &session.macros));
        }
        if !self.open {
            return requests;
        }
        self.follow(&session.macros);
        let shown = ui::dialog(ui.ctx(), &translate(TITLE), |ui| {
            self.contents(ui, session, &mut requests)
        });
        if shown.dismissed || shown.inner {
            self.open = false;
            self.files = None;
            macro_file::give_up();
        }
        self.naming_dialog(ui, &mut session.macros, &mut requests);
        self.select_dialog(ui, session);
        requests
    }

    /// Keeps the choice on a macro of `macros`, on the one New made once it is saved, and the
    /// steps shown those of the macro chosen.
    fn follow(&mut self, macros: &Macros) {
        let made = self.made.as_ref();
        let found = made.and_then(|name| macros.list.iter().position(|each| &each.name == name));
        if let Some(at) = found {
            self.made = None;
            self.choose(at, macros);
        }
        self.chosen = self.chosen.min(macros.list.len().saturating_sub(1));
        let Some(chosen) = macros.at(self.chosen) else {
            return;
        };
        let shown = self.editing.as_ref().map(|(name, _)| name.as_str());
        if shown != Some(chosen.name.as_str()) {
            self.choose(self.chosen, macros);
        }
    }

    /// Chooses the macro at `at` in Macros, showing its steps.
    fn choose(&mut self, at: usize, macros: &Macros) {
        let Some(chosen) = macros.at(at) else {
            return;
        };
        self.chosen = at;
        self.editing = Some((chosen.name.clone(), chosen.steps.clone()));
        self.step = None;
    }

    /// Macros and its buttons, Steps and theirs, then Apply to Project, Files and Close; true
    /// once Close is pressed.
    fn contents(
        &mut self,
        ui: &mut Ui,
        session: &mut Session,
        requests: &mut Vec<Request>,
    ) -> bool {
        let names: Vec<&str> = session
            .macros
            .list
            .iter()
            .map(|each| each.name.as_str())
            .collect();
        if let Some(at) = ui::list(ui, &t("Macros"), &names, Some(self.chosen)) {
            self.choose(at, &session.macros);
        }
        self.macro_buttons(ui, &mut session.macros, requests);
        let rows = self.step_rows(session);
        let rows: Vec<&str> = rows.iter().map(String::as_str).collect();
        if let Some(at) = ui::list(ui, &t("Steps"), &rows, self.step) {
            self.step = Some(at);
        }
        self.step_buttons(ui, requests);
        if let Some(problem) = &self.problem {
            ui::notice(ui, Notice::Danger, &translate(TITLE), &translate(problem));
        }
        self.closing_buttons(ui, requests)
    }

    /// Each step of the chosen macro as Steps names it: its number, its command and its
    /// parameters, such as 02 Fade In.
    fn step_rows(&self, session: &Session) -> Vec<String> {
        let steps = self.editing.as_ref().map_or(&[][..], |(_, steps)| steps);
        let row = |(at, step): (usize, &Step)| {
            let name = translate(&command_name(session, &step.command));
            format!("{:02} {name}{}", at + 1, parameters(&step.args))
        };
        steps.iter().enumerate().map(row).collect()
    }

    /// New, Remove and Rename, for a macro of the person's own, Restore, for one that comes with
    /// the tool, and Import and Export.
    fn macro_buttons(&mut self, ui: &mut Ui, macros: &mut Macros, requests: &mut Vec<Request>) {
        let own = macros.at(self.chosen).is_some_and(|each| !each.built_in());
        ui.horizontal(|ui| {
            if ui::button(ui, &t("New")).clicked() {
                self.naming = Some(Naming::New(String::new()));
            }
            if enabled_button(ui, &t("Remove"), own) {
                macros.remove(self.chosen);
                macros.keep();
                self.chosen = self.chosen.saturating_sub(1);
            }
            if enabled_button(ui, &t("Rename"), own) {
                let name = macros.at(self.chosen).map(|each| each.name.clone());
                self.naming = Some(Naming::Rename(name.unwrap_or_default()));
            }
            if enabled_button(ui, &t("Restore"), !own) {
                macros.restore(self.chosen);
                macros.keep();
                self.editing = None;
            }
            self.file_buttons(ui, macros, requests);
        });
    }

    /// Import, which reads a macro from a text file, and Export, which saves the chosen one.
    fn file_buttons(&mut self, ui: &mut Ui, macros: &Macros, requests: &mut Vec<Request>) {
        if ui::button(ui, &t("Import")).clicked() {
            ask_import();
        }
        match imported() {
            Some(Ok((name, steps))) => requests.push(save_request(&name, &steps)),
            Some(Err(problem)) => self.problem = Some(problem),
            None => {}
        }
        let chosen = macros.at(self.chosen);
        if ui::button(ui, &t("Export")).clicked() {
            self.problem = None;
            chosen.inspect(|chosen| ask_export(&chosen.name));
        }
        if let Some(problem) = chosen.and_then(exported) {
            self.problem = Some(problem);
        }
    }

    /// Insert and Edit, which open Select Command, Delete, Move Up, Move Down and Save.
    fn step_buttons(&mut self, ui: &mut Ui, requests: &mut Vec<Request>) {
        let chosen = self.step;
        ui.horizontal(|ui| {
            if ui::button(ui, &t("Insert")).clicked() {
                self.selecting = Some(SelectCommand::inserting(chosen));
            }
            let step = chosen.and_then(|at| self.steps().get(at).cloned());
            if enabled_button(ui, &t("Edit"), step.is_some()) {
                self.selecting = step
                    .zip(chosen)
                    .map(|(step, at)| SelectCommand::editing(at, &step));
            }
            if enabled_button(ui, &t("Delete"), chosen.is_some()) {
                self.delete_step();
            }
            if enabled_button(ui, &t("Move Up"), chosen.is_some_and(|at| at > 0)) {
                self.move_step(-1);
            }
            let last = self.steps().len().saturating_sub(1);
            if enabled_button(ui, &t("Move Down"), chosen.is_some_and(|at| at < last)) {
                self.move_step(1);
            }
            if ui::button(ui, &t("Save")).clicked() {
                requests.extend(
                    self.editing
                        .as_ref()
                        .map(|(name, steps)| save_request(name, steps)),
                );
            }
        });
    }

    /// Apply to Project and Files, which run the chosen macro, and Close; true once Close is
    /// pressed.
    fn closing_buttons(&mut self, ui: &mut Ui, requests: &mut Vec<Request>) -> bool {
        let chosen = Json::Number(self.chosen as f64);
        ui.horizontal(|ui| {
            if ui::button(ui, &t("Apply to Project")).clicked() {
                requests.push((
                    "tools.apply-macro",
                    Json::object([("macro", chosen.clone())]),
                ));
            }
            if ui::button(ui, &t("Files")).clicked() {
                self.files = Some(Asked::new(ask_files(), chosen));
            }
            requests.extend(files_request(&mut self.files));
            ui::primary_button(ui, &t("Close")).clicked()
        })
        .inner
    }

    /// The steps of the chosen macro as edited.
    fn steps(&self) -> &[Step] {
        self.editing.as_ref().map_or(&[][..], |(_, steps)| steps)
    }

    fn delete_step(&mut self) {
        let (Some(at), Some((_, steps))) = (self.step, self.editing.as_mut()) else {
            return;
        };
        if at < steps.len() {
            steps.remove(at);
        }
        self.step = None;
    }

    /// Moves the chosen step `by` places, -1 up or 1 down.
    fn move_step(&mut self, by: isize) {
        let (Some(at), Some((_, steps))) = (self.step, self.editing.as_mut()) else {
            return;
        };
        let to = at.saturating_add_signed(by);
        if to < steps.len() && at < steps.len() {
            steps.swap(at, to);
            self.step = Some(to);
        }
    }

    /// New Macro or Rename Macro, while one asks for a name: OK makes or renames the macro.
    fn naming_dialog(&mut self, ui: &Ui, macros: &mut Macros, requests: &mut Vec<Request>) {
        let Some(naming) = self.naming.as_mut() else {
            return;
        };
        let (title, name) = match naming {
            Naming::New(name) => (t("New Macro"), name),
            Naming::Rename(name) => (t("Rename Macro"), name),
        };
        let shown = ui::dialog(ui.ctx(), &title, |ui| {
            ui::form(ui, &title, |form| form.text(&t("Macro name"), name));
            ui::dialog_buttons(ui, &t("OK"), !name.trim().is_empty())
        });
        if shown.inner == Some(Choice::Apply) {
            self.name_chosen(macros, requests);
        }
        if shown.dismissed || shown.inner.is_some() {
            self.naming = None;
        }
    }

    /// Makes the macro New named, empty, or renames the chosen one, as OK in New Macro or Rename
    /// Macro does.
    fn name_chosen(&mut self, macros: &mut Macros, requests: &mut Vec<Request>) {
        match self.naming.take() {
            Some(Naming::New(name)) => {
                let name = name.trim().to_string();
                requests.push(save_request(&name, &[]));
                self.made = Some(name);
            }
            Some(Naming::Rename(name)) => {
                self.problem = macros.rename(self.chosen, name.trim()).err();
                macros.keep();
                self.editing = None;
            }
            None => {}
        }
    }

    /// Select Command, while Insert or Edit has it open: OK puts its step into the chosen
    /// macro's steps.
    fn select_dialog(&mut self, ui: &Ui, session: &Session) {
        let Some(selecting) = self.selecting.as_mut() else {
            return;
        };
        let (closed, step) = selecting.show(ui, session);
        let place = selecting.place();
        if closed {
            self.selecting = None;
        }
        let (Some(step), Some((_, steps))) = (step, self.editing.as_mut()) else {
            return;
        };
        match place {
            (at, true) if at < steps.len() => steps[at] = step,
            (at, _) => steps.insert(at.min(steps.len()), step),
        }
    }

    /// The Macros Palette: a macro to choose and Apply, which runs it on the project.
    fn palette_dialog(&mut self, ui: &Ui, macros: &Macros) -> Option<Request> {
        let names: Vec<&str> = macros.list.iter().map(|each| each.name.as_str()).collect();
        let shown = ui::dialog(ui.ctx(), &translate(PALETTE), |ui| {
            if let Some(at) = ui::list(ui, &t("Macros"), &names, Some(self.chosen)) {
                self.chosen = at;
            }
            ui::dialog_buttons(ui, &t("Apply"), self.chosen < names.len())
        });
        if shown.dismissed || shown.inner.is_some() {
            self.palette = false;
        }
        let chosen = Json::Number(self.chosen as f64);
        let apply = shown.inner == Some(Choice::Apply);
        apply.then(|| ("tools.apply-macro", Json::object([("macro", chosen)])))
    }
}

/// A button named `name` that can be pressed while `enabled`; whether it was.
fn enabled_button(ui: &mut Ui, name: &str, enabled: bool) -> bool {
    ui.add_enabled_ui(enabled, |ui| ui::button(ui, name))
        .inner
        .clicked()
}

/// The parameters of a step as Steps shows them after its command, such as : peakAmplitude=-1.
fn parameters(args: &Json) -> String {
    let Json::Object(members) = args else {
        return String::new();
    };
    if members.is_empty() {
        return String::new();
    }
    let member = |(key, value): &(String, Json)| format!("{key}={value}");
    let written: Vec<String> = members.iter().map(member).collect();
    format!(": {}", written.join(", "))
}

/// The command Save runs: macro.save with the macro's name and steps.
fn save_request(name: &str, steps: &[Step]) -> Request {
    let steps = steps.iter().map(Step::to_json).collect();
    (
        "macro.save",
        Json::object([("name", name.into()), ("steps", steps)]),
    )
}

/// Asks for the audio files Files runs the macro on.
fn ask_files() -> Picking {
    let audio = ["wav", "mp3", "ogg", "opus", "flac", "aif", "aiff"];
    let ask = Ask::new(t("Select files for batch processing"));
    files::open(&ask.kind(t("Audio files"), &audio).several())
}

/// The command Files runs once files are chosen in the dialog it `asked` with: macro.files on
/// them, writing what it makes into the macro output folder.
fn files_request(asked: &mut Option<Asked<Json>>) -> Option<Request> {
    let (paths, chosen) = Asked::answered(asked)?;
    if paths.is_empty() {
        return None;
    }
    let files = files_argument(&paths);
    let files = files
        .get("files")
        .cloned()
        .unwrap_or(Json::Array(Vec::new()));
    let args = [
        ("macro", chosen),
        ("files", files),
        ("write", Json::Bool(true)),
    ];
    Some(("macro.files", Json::object(args)))
}

/// Tools > Apply Macro: Palette, then an item for each macro, which runs it on the project;
/// whether Palette was chosen.
pub fn apply_macro_menu(ui: &mut Ui, macros: &Macros, requests: &mut Vec<Request>) -> bool {
    let palette = ui::menu_item(ui, &t("Palette"), None).clicked();
    ui.separator();
    for (at, each) in macros.list.iter().enumerate() {
        if ui::menu_item(ui, &each.name, None).clicked() {
            let chosen = Json::Number(at as f64);
            requests.push(("tools.apply-macro", Json::object([("macro", chosen)])));
        }
    }
    palette
}
