//! Select Command, which Insert and Edit in the Macro Manager open: every command a step can run,
//! its parameters as text, and Edit Parameters, which shows an effect's settings to set them.

use super::NOT_STEPS;
use crate::model::{effect::Effect, field::Kind};
use crate::model::{macros::Step, session::Session};
use crate::shared::field_controls::field_control;
use crate::shared::json::{Json, set};
use crate::shared::text::translate;
use eframe::egui::Ui;
use openware_native::text::t;
use openware_native::ui::{self, Choice, Form};

const TITLE: &str = "Select Command";

/// Select Command while open: where its step goes, the command chosen, the Parameters text, and
/// the settings of Edit Parameters while that is open.
pub struct SelectCommand {
    /// The index the step goes to, and whether it takes the place of the step there, as Edit
    /// does, rather than going before it.
    place: (usize, bool),
    chosen: Option<String>,
    parameters: String,
    editing: Option<Json>,
}

impl SelectCommand {
    /// Select Command as Insert opens it: its step goes after the step `chosen`, or last.
    pub fn inserting(chosen: Option<usize>) -> SelectCommand {
        let at = chosen.map_or(usize::MAX, |at| at + 1);
        SelectCommand {
            place: (at, false),
            chosen: None,
            parameters: "{}".to_string(),
            editing: None,
        }
    }

    /// Select Command as Edit opens it on `step`, the step at `at`.
    pub fn editing(at: usize, step: &Step) -> SelectCommand {
        SelectCommand {
            place: (at, true),
            chosen: Some(step.command.clone()),
            parameters: step.args.to_string(),
            editing: None,
        }
    }

    /// Where its step goes, and whether it takes the place of the step there.
    pub fn place(&self) -> (usize, bool) {
        self.place
    }

    /// The dialog, with the commands of `session`, and Edit Parameters over it while open:
    /// whether it closed, and the step OK made.
    pub fn show(&mut self, ui: &Ui, session: &Session) -> (bool, Option<Step>) {
        let listed = step_commands(session);
        let effect = self.effect(session);
        let shown = ui::dialog(ui.ctx(), &translate(TITLE), |ui| {
            self.contents(ui, &listed, effect)
        });
        if let Some(effect) = effect {
            self.parameters_dialog(ui, effect);
        }
        let step = (shown.inner == Some(Choice::Apply))
            .then(|| self.step())
            .flatten();
        (shown.dismissed || shown.inner.is_some(), step)
    }

    /// Commands, Parameters and Edit Parameters, then Cancel and OK.
    fn contents(
        &mut self,
        ui: &mut Ui,
        listed: &[(String, &'static str)],
        effect: Option<&'static Effect>,
    ) -> Option<Choice> {
        let names: Vec<String> = listed.iter().map(|(name, _)| shown_place(name)).collect();
        let names: Vec<&str> = names.iter().map(String::as_str).collect();
        let chosen = self.chosen.as_deref();
        let at = listed.iter().position(|(_, id)| Some(*id) == chosen);
        if let Some(picked) = ui::list(ui, &t("Commands"), &names, at) {
            self.chosen = Some(listed[picked].1.to_string());
            self.parameters = "{}".to_string();
        }
        ui::form(ui, &translate(TITLE), |form| {
            form.text(&t("Parameters"), &mut self.parameters)
        });
        let can_edit = effect.is_some_and(|effect| !effect.fields.is_empty());
        let edit = ui.add_enabled_ui(can_edit, |ui| ui::button(ui, &t("Edit Parameters")));
        if edit.inner.clicked() {
            self.editing = Some(self.arguments().unwrap_or(Json::Object(Vec::new())));
        }
        ui::dialog_buttons(ui, &t("OK"), self.step().is_some())
    }

    /// The effect the chosen command applies, if it applies one.
    fn effect(&self, session: &Session) -> Option<&'static Effect> {
        let chosen = self.chosen.as_deref()?;
        let effects = session.effects();
        effects.into_iter().find(|effect| effect.command == chosen)
    }

    /// The parameters typed, if they read as an object.
    fn arguments(&self) -> Option<Json> {
        let parsed = Json::parse(&self.parameters).ok();
        parsed.filter(|parsed| matches!(parsed, Json::Object(_)))
    }

    /// The step the chosen command and the parameters make, once both are good.
    fn step(&self) -> Option<Step> {
        let command = self.chosen.as_deref()?;
        Some(Step::new(command, self.arguments()?))
    }

    /// Edit Parameters, named after `effect`, with a control for each of its settings: OK puts
    /// them into Parameters.
    fn parameters_dialog(&mut self, ui: &Ui, effect: &'static Effect) {
        let Some(settings) = self.editing.as_mut() else {
            return;
        };
        let name = translate(effect.name);
        let shown = ui::dialog(ui.ctx(), &name, |ui| {
            ui::form(ui, &name, |form| setting_rows(form, effect, settings));
            ui::dialog_buttons(ui, &t("OK"), true)
        });
        if shown.inner == Some(Choice::Apply) {
            self.parameters = settings.to_string();
        }
        if shown.dismissed || shown.inner.is_some() {
            self.editing = None;
        }
    }
}

/// Every command a step can run, by its name, as Commands lists them: those of the menus by
/// their place, such as Effect > Fading > Fade In, then the rest by id.
fn step_commands(session: &Session) -> Vec<(String, &'static str)> {
    let runs = |id: &&'static str| !NOT_STEPS.contains(id);
    let named = |id: &'static str| (command_place(session, id), id);
    let mut listed: Vec<(String, &'static str)> = session
        .commands()
        .into_iter()
        .filter(runs)
        .map(named)
        .collect();
    listed.sort();
    listed
}

/// A row for each setting of `effect`, showing its value among `settings`, or its default, and
/// putting what is typed or chosen there into `settings`.
fn setting_rows(form: &mut Form, effect: &Effect, settings: &mut Json) {
    let defaults = effect.defaults();
    for field in effect.fields {
        let showing = settings.over(Some(&defaults));
        let switch = matches!(field.kind, Kind::Switch);
        let label = if switch {
            String::new()
        } else {
            translate(field.label)
        };
        let typed = form.row(&label, |ui| field_control(ui, field, &showing));
        if let Some(value) = typed {
            set(settings, field.arg, value);
        }
    }
}

/// The names of the commands a step can run that have no place in the menus.
const UNPLACED: [(&str, &str); 2] = [("select.time", "Select Time"), ("save", "Export Audio")];

/// The place of the command `id` in the menus, such as Effect > Fading > Fade In, its name for
/// one of UNPLACED, or its id for any other.
fn command_place(session: &Session, id: &str) -> String {
    let unplaced = UNPLACED.iter().find(|(command, _)| *command == id);
    let binding = session.shortcuts.binding(id);
    match (binding, unplaced) {
        (Some(binding), _) => binding.path.clone(),
        (None, Some((_, name))) => name.to_string(),
        (None, None) => id.to_string(),
    }
}

/// `place`, a command's place in the menus such as Effect > Fading > Fade In, with each name on
/// the way in the language the editor is shown in.
fn shown_place(place: &str) -> String {
    let names: Vec<String> = place.split(" > ").map(translate).collect();
    names.join(" > ")
}

/// The name of the command `id` as its menu item reads, such as Fade In, or its id for a command
/// without one.
pub fn command_name(session: &Session, id: &str) -> String {
    let place = command_place(session, id);
    place.rsplit(" > ").next().unwrap_or(id).to_string()
}
