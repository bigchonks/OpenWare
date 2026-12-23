//! An effect's dialog: its settings, the Presets and settings menu, and Preview, Cancel and Apply
//! (Generate for a generator), with the Save Preset dialog over it while a preset is named.

use super::fields::{factory_presets, settings_form};
use crate::model::effect::{Effect, set};
use crate::model::{presets, project::Project, session::Request};
use crate::shared::{chosen_files::picked_file, json::Json, text::translate};
use eframe::egui::{Key, Ui};
use openware_native::files::{self, Ask};
use openware_native::text::t;
use openware_native::ui::{self, Choice, Notice};

/// The dialogs Import and Export open, by the names they are kept under.
const IMPORT: &str = "effect.import";
const EXPORT: &str = "effect.export";

/// An effect's dialog while it is open.
pub struct EffectDialog {
    pub effect: &'static Effect,
    /// The values it shows, keyed by arg name.
    settings: Json,
    /// What Preset name holds while the Save Preset dialog is open.
    naming: Option<String>,
    /// What the alert in the dialog says, once Apply or Preview has met a reason the effect
    /// cannot apply yet.
    alert: Option<String>,
}

impl EffectDialog {
    /// The dialog of `effect` as it opens on the selected audio; without any, the text of the No
    /// audio selected message that opens instead.
    pub fn open(effect: &'static Effect, project: &Project) -> Result<EffectDialog, String> {
        effect.needs_audio(project)?;
        let settings = effect.settings(project, None, &Json::Null);
        let (naming, alert) = (None, None);
        Ok(EffectDialog {
            effect,
            settings,
            naming,
            alert,
        })
    }

    /// Shows the dialog over the main window, adding the command Preview or Apply runs to
    /// `requests`; false once Cancel, Apply or Escape closes it.
    pub fn show(&mut self, ui: &Ui, project: &Project, requests: &mut Vec<Request>) -> bool {
        let name = translate(self.effect.name);
        let shown = ui::dialog(ui.ctx(), &name, |ui| self.contents(ui, project, requests));
        let open = shown.inner && !shown.dismissed;
        self.save_preset(ui, requests);
        if !open {
            [IMPORT, EXPORT].into_iter().for_each(files::give_up);
        }
        open
    }

    fn contents(&mut self, ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) -> bool {
        let effect = self.effect;
        if steps(ui, effect, requests) {
            return false;
        }
        settings_form(ui, effect, project, &mut self.settings);
        if let Some(note) = effect.note {
            ui.label(note(project, &self.settings));
        }
        let preview = ui.horizontal(|ui| {
            self.presets_menu(ui, project);
            self.import(project);
            self.export();
            ui::button(ui, &t("Preview")).clicked()
        });
        let choice = self.closing_row(ui, project);
        self.run(project, requests, (preview.inner, choice))
    }

    /// The dialog's alert while it has one, the reason the effect cannot apply while there is one,
    /// then Cancel and Apply (Generate for a generator), which is disabled for as long; the button
    /// pressed.
    fn closing_row(&self, ui: &mut Ui, project: &Project) -> Option<Choice> {
        if let Some(text) = &self.alert {
            ui::notice(ui, Notice::Danger, "", &translate(text));
        }
        let refusal = (self.effect.refuses)(project, &self.settings);
        if let Some(reason) = &refusal {
            ui::hint(ui, &translate(reason));
        }
        let apply = match self.effect.generates() {
            true => t("Generate"),
            false => t("Apply"),
        };
        ui::dialog_buttons(ui, &apply, refusal.is_none())
    }

    /// Adds the command that Preview, when `preview`, or Apply, when `choice` is Apply, runs to
    /// `requests`; whether the dialog stays open, which it does until Cancel or Apply, or while
    /// the effect cannot apply yet, whose reason the command rejects with and the dialog's alert
    /// then shows.
    fn run(
        &mut self,
        project: &Project,
        requests: &mut Vec<Request>,
        (preview, choice): (bool, Option<Choice>),
    ) -> bool {
        let effect = self.effect;
        let apply = choice == Some(Choice::Apply);
        let mut args = effect.kept(&self.settings);
        if apply {
            requests.push((effect.command, args.clone()));
        }
        if preview {
            set(&mut args, "preview", Json::Bool(true));
            requests.push((effect.command, args));
        }
        let unready = (preview || apply).then(|| (effect.unready)(project));
        if let Some(problem) = unready.flatten() {
            self.alert = Some(problem);
            return true;
        }
        choice.is_none()
    }

    /// Takes `problem` when it is what the dialog's alert already says, as its command rejected
    /// with it, so that it does not show again over the dialog.
    pub fn take_problem(&self, problem: &mut Option<String>) {
        problem.take_if(|problem| self.alert.as_ref() == Some(problem));
    }

    /// The Presets and settings menu: User Presets chooses one, Save Preset names the settings
    /// as one, Delete Preset removes one, Defaults puts every field back, Factory Presets offers
    /// the effect's own, and Import and Export read and write the settings as a file.
    fn presets_menu(&mut self, ui: &mut Ui, project: &Project) {
        ui::menu(ui, &t("Presets and settings"), |ui| {
            self.presets_items(ui, project)
        });
    }

    /// The items of the Presets and settings menu, each doing what it says once chosen.
    fn presets_items(&mut self, ui: &mut Ui, project: &Project) {
        let effect = self.effect;
        let presets = presets::user_presets(effect.command);
        if let Some(name) = preset_submenu(ui, &t("User Presets"), &presets) {
            self.settings = effect.settings(project, Some(name), &Json::Null);
        }
        if ui::menu_item(ui, &t("Save Preset"), None).clicked() {
            self.naming = Some(String::new());
        }
        if let Some(name) = preset_submenu(ui, &t("Delete Preset"), &presets) {
            presets::keep_preset(effect.command, name, None);
        }
        if ui::menu_item(ui, &t("Defaults"), None).clicked() {
            self.settings = effect.defaults();
            let defaults = effect.kept(&self.settings);
            effect.type_in(project, &mut self.settings, &defaults);
        }
        if let Some(values) = factory_presets(ui, effect) {
            self.settings = effect.settings(project, None, &values);
        }
        let ask = |title| Ask::new(title).kind(t("Effect parameters"), &["txt"]);
        if ui::menu_item(ui, &t("Import"), None).clicked() {
            let ask = ask(t("Import Effect Parameters"));
            files::ask(IMPORT, files::open(&ask));
        }
        if ui::menu_item(ui, &t("Export"), None).clicked() {
            let ask = ask(t("Export Effect Parameters"));
            let ask = ask.named(format!("{}.txt", effect.name));
            files::ask(EXPORT, files::save(&ask));
        }
    }

    /// Types in the settings of the file chosen for Import, one Export wrote, once it is.
    fn import(&mut self, project: &Project) {
        let text = picked_file(IMPORT).and_then(|path| files::read_text(path).ok());
        if let Some(values) = text.and_then(|text| Json::parse(&text).ok()) {
            self.effect.type_in(project, &mut self.settings, &values);
        }
    }

    /// Writes the settings to the file named for Export, once it is.
    fn export(&self) {
        let Some(path) = picked_file(EXPORT) else {
            return;
        };
        let settings = self.effect.kept(&self.settings).to_string();
        if let Err(error) = files::write(path, settings.as_bytes()) {
            eprintln!("The effect parameters cannot be written: {error}");
        }
    }

    /// The Save Preset dialog while it is open: OK, or Enter in Preset name, saves the settings as
    /// a user preset of the name typed; Cancel and Escape close it without saving.
    fn save_preset(&mut self, ui: &Ui, requests: &mut Vec<Request>) {
        let Some(name) = &mut self.naming else {
            return;
        };
        let shown = ui::dialog(ui.ctx(), &t("Save Preset"), |ui| preset_name(ui, name));
        if shown.inner == Some(Choice::Apply) {
            let effect = self.effect;
            let args = Json::object([
                ("effect", effect.command.into()),
                ("name", name.as_str().into()),
                ("settings", effect.kept(&self.settings)),
            ]);
            requests.push(("effect.save-preset", args));
        }
        if shown.inner.is_some() || shown.dismissed {
            self.naming = None;
        }
    }
}

/// A submenu named `name` with an item for each of the user `presets`; the name of the one
/// chosen.
fn preset_submenu<'a, T>(ui: &mut Ui, name: &str, presets: &'a [(String, T)]) -> Option<&'a str> {
    let mut chosen = None;
    ui::submenu(ui, name, |ui| {
        for (preset, _) in presets {
            if ui::menu_item(ui, preset, None).clicked() {
                chosen = Some(preset.as_str());
            }
        }
    });
    chosen
}

/// The Save Preset dialog's Preset name textbox, which has the focus while it is empty, then Cancel
/// and OK; OK once Enter in the textbox or OK keeps the name, or Cancel.
fn preset_name(ui: &mut Ui, name: &mut String) -> Option<Choice> {
    let field = ui::text_field(ui, &t("Preset name"), name);
    let entered = field.lost_focus() && ui.input(|input| input.key_pressed(Key::Enter));
    if !field.has_focus() && !entered && name.is_empty() {
        field.request_focus();
    }
    let choice = ui::dialog_buttons(ui, &t("OK"), true);
    entered.then_some(Choice::Apply).or(choice)
}

/// The steps the effect's dialog offers before its settings, each what it says and its button,
/// which adds the step's command to `requests`; true once one is pressed, closing the dialog.
fn steps(ui: &mut Ui, effect: &Effect, requests: &mut Vec<Request>) -> bool {
    let mut pressed = false;
    for (says, button, command) in effect.steps {
        ui.label(translate(says));
        if ui::button(ui, &translate(button)).clicked() {
            requests.push((command, Json::Null));
            pressed = true;
        }
    }
    pressed
}
