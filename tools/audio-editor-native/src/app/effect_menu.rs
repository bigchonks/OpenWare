//! The Effect menu: Repeat Last Effect, then a submenu of effects for each group of them; the
//! Generate, Analyze and Tools menus.

use super::menus::{Item, Opens, commands, ctrl, item, key};
use super::message::message;
use crate::features::effects::{CONTRAST, ContrastWindow, EffectDialog, FrequencyWindow};
use crate::features::effects::{MEASURE_RMS, PLOT_SPECTRUM};
use crate::features::{export, macros::apply_macro_menu, workspace::choose_sample_data};
use crate::model::effect::Effect;
use crate::model::project::Project;
use crate::model::session::{Request, Session};
use crate::shared::json::Json;
use crate::shared::keys::shown;
use crate::shared::text::translate;
use eframe::egui::{Key, Ui};
use openware_native::text::{t, t_with};
use openware_native::ui;

/// Repeat Last Effect (named after the last effect applied) and Add Realtime Effects, first.
pub(super) const REPEAT: [Item; 2] = [
    item("Repeat Last Effect", "effect.repeat-last", ctrl(Key::R)),
    item("Add Realtime Effects", "effect.add-realtime", key(Key::E)),
];

/// The Analyze menu's analyzers without settings: each item's name and the command it runs.
pub(super) const ANALYZERS: [(&str, &str); 1] = [(MEASURE_RMS, "analyze.measure-rms")];

/// An effect's dialog, or a message, while one is open: the No audio selected message that opens
/// in place of a dialog without audio selected, or what an analyzer found, by its title.
/// Also the Contrast and Frequency Analysis windows.
#[derive(Default)]
pub(super) struct EffectWindows {
    dialog: Option<EffectDialog>,
    message: Option<(&'static str, String)>,
    contrast: Option<ContrastWindow>,
    spectrum: Option<FrequencyWindow>,
    /// The file Sample Data Export asks for once Apply closed its dialog.
    sample_data: Option<export::SampleDataFile>,
}

impl EffectWindows {
    /// Opens the dialog of `effect` on the selected audio, or without any the message.
    pub(super) fn open(&mut self, effect: &'static Effect, project: &Project) {
        match EffectDialog::open(effect, project) {
            Ok(dialog) => self.dialog = Some(dialog),
            Err(text) => self.message = Some(("No audio selected", text)),
        }
    }

    /// Runs the analyzer `command` on the selected audio, as its item in the Analyze menu does,
    /// or a refusing effect's; shows its message, or failure, in dialog `name`.
    pub(super) fn analyze(&mut self, session: &mut Session, name: &'static str, command: &str) {
        let result = session.run(command, &Json::Null).unwrap_or(Json::Null);
        let text = result.get("message").and_then(Json::as_str);
        let problem = session.project.problem.take();
        let text = text.or(problem.as_deref());
        self.message = text.map(|text| (name, text.to_string()));
    }

    /// Opens side window `name`: Contrast, or Frequency Analysis of `project`.
    pub(super) fn open_beside(&mut self, name: &str, project: &Project) {
        match name {
            CONTRAST => _ = self.contrast.get_or_insert_default(),
            _ => self.spectrum = Some(FrequencyWindow::open(project)),
        }
    }

    /// Whether a modal dialog is open.
    pub(super) fn is_open(&self) -> bool {
        self.dialog.is_some() || self.message.is_some()
    }

    /// Shows what is open, adding the command a dialog's Preview or Apply runs to `requests`; a
    /// problem that command met shows in the dialog, as its alert, rather than over it.
    /// Apply's report shows in a message once the dialog closes.
    pub(super) fn show(&mut self, ui: &Ui, project: &mut Project, requests: &mut Vec<Request>) {
        self.contrast.take_if(|w| !w.show(ui, project, requests));
        self.spectrum.take_if(|w| !w.show(ui, project, requests));
        if let Some(dialog) = &mut self.dialog {
            dialog.take_problem(&mut project.problem);
            let asked = requests.len();
            if !dialog.show(ui, project, requests) {
                let applied = requests.get(asked);
                self.message = applied.and_then(|(_, args)| report(dialog.effect, project, args));
                if dialog.effect == &export::SAMPLE_DATA_EXPORT {
                    self.sample_data = export::ask_sample_data_file(requests, asked);
                }
                self.dialog = None;
            }
        }
        requests.extend(export::save_sample_data(&mut self.sample_data));
        if let Some((title, text)) = &self.message
            && message(ui, Some(title), text)
        {
            self.message = None;
        }
    }
}

/// `effect`'s name and report when Apply runs it with `args`.
fn report(effect: &Effect, project: &Project, args: &Json) -> Option<(&'static str, String)> {
    let settings = effect.settings(project, None, args);
    let report = (effect.reports)(project, &settings)?;
    let text = report.get("message")?.as_str()?;
    Some((effect.name, text.to_string()))
}

/// The Effect menu's submenus, in order.
pub(super) const GROUPS: [&str; 10] = [
    "Volume and Compression",
    "Fading",
    "Pitch and Tempo",
    "EQ and Filters",
    "Noise Removal and Repair",
    "Delay and Reverb",
    "Distortion and Modulation",
    "Special",
    "Spectral Tools",
    "Legacy",
];

/// The Effect menu of `effects`, ordered as Effect menu organization in Preferences chooses,
/// adding Repeat Last Effect's command to `requests` when it is chosen; then the dialog of the
/// effect chosen. Repeat Last Effect is named after the last effect
/// applied, such as Repeat Amplify, and disabled before any.
pub(super) fn effect_menu(
    ui: &mut Ui,
    effects: &[&'static Effect],
    project: &Project,
    requests: &mut Vec<Request>,
) -> Option<Opens> {
    commands(ui, &REPEAT[1..], requests);
    let last = project.effects.last.as_ref().map(|(effect, _)| effect.name);
    let repeat = last.map_or(translate(REPEAT[0].name), |name| {
        t_with("Repeat {name}", &[("name", &translate(name))])
    });
    let keys = shown(ui, REPEAT[0].command, REPEAT[0].keys);
    let item = ui.add_enabled_ui(last.is_some(), |ui| {
        ui::menu_item(ui, &repeat, keys.as_ref())
    });
    if item.inner.clicked() {
        requests.push((REPEAT[0].command, Json::Null));
    }
    let organization = project.preferences.text("effectMenuOrganization");
    match organization {
        "sort-by-effect-name" => sorted_menu(ui, effects, project, requests),
        "group-by-type" => {
            let mut chosen = None;
            ui::submenu(ui, &t("Built-in"), |ui| {
                chosen = sorted_menu(ui, effects, project, requests);
            });
            chosen
        }
        _ => category_menus(ui, effects, project, requests),
    }
}

/// A submenu for each group of `effects` that has any, in the order of GROUPS, as Effect menu
/// organization's Group by category has them; what the effect chosen opens.
fn category_menus(
    ui: &mut Ui,
    effects: &[&'static Effect],
    project: &Project,
    requests: &mut Vec<Request>,
) -> Option<Opens> {
    let mut chosen = None;
    for group in GROUPS {
        if !effects.iter().any(|effect| effect.group == group) {
            continue;
        }
        ui::submenu(ui, &translate(group), |ui| {
            chosen = group_menu(ui, (effects, group), project, requests).or(chosen);
        });
    }
    chosen
}

/// An item for each effect of the Effect menu among `effects`, sorted by the name it shows, as Effect menu
/// organization's Sort by effect name has them; what the effect chosen opens.
fn sorted_menu(
    ui: &mut Ui,
    effects: &[&'static Effect],
    project: &Project,
    requests: &mut Vec<Request>,
) -> Option<Opens> {
    let mut listed: Vec<&'static Effect> = effects.to_vec();
    listed.retain(|effect| GROUPS.contains(&effect.group));
    listed.sort_by_cached_key(|effect| translate(effect.name));
    effect_items(ui, listed.into_iter(), project, requests)
}

/// The Generate menu of the generators among `effects`, by the name each shows; then the dialog
/// of the one chosen.
pub(super) fn generate_menu(ui: &mut Ui, effects: &[&'static Effect]) -> Option<Opens> {
    let mut generators: Vec<&'static Effect> = effects.to_vec();
    generators.retain(|effect| effect.generates());
    generators.sort_by_cached_key(|effect| translate(effect.name));
    let mut chosen = None;
    for generator in generators {
        let keys = shown(ui, generator.command, None);
        if ui::menu_item(ui, &translate(generator.name), keys.as_ref()).clicked() {
            chosen = Some(Opens::Effect(generator));
        }
    }
    chosen
}

/// Analyze menu: Contrast, Plot Spectrum, Analyze `effects`, ANALYZERS; what opens.
pub(super) fn analyze_menu(
    ui: &mut Ui,
    effects: &[&'static Effect],
    project: &Project,
    requests: &mut Vec<Request>,
) -> Option<Opens> {
    let contrast = ui::menu_item(ui, &translate(CONTRAST), None).clicked();
    let mut chosen = contrast.then_some(Opens::Beside(CONTRAST));
    let audio = project.selection.end > project.selection.start
        && project.tracks.iter().any(|track| track.audio_selected());
    let plot = ui.add_enabled_ui(audio, |ui| {
        ui::menu_item(ui, &translate(PLOT_SPECTRUM), None)
    });
    if plot.inner.clicked() {
        chosen = Some(Opens::Beside(PLOT_SPECTRUM));
    }
    chosen = group_menu(ui, (effects, "Analyze"), project, requests).or(chosen);
    for (name, command) in ANALYZERS {
        let keys = shown(ui, command, None);
        if ui::menu_item(ui, &translate(name), keys.as_ref()).clicked() {
            chosen = Some(Opens::Analysis(name, command));
        }
    }
    chosen
}

/// The Tools menu of `session`: Macro Manager and Apply Macro, then its effects, then Sample
/// Data Import (picks a file first); what opens.
pub(super) fn tools_menu(
    ui: &mut Ui,
    session: &Session,
    requests: &mut Vec<Request>,
) -> Option<Opens> {
    let mut chosen = None;
    if ui::menu_item(ui, &t("Macro Manager"), None).clicked() {
        chosen = Some(Opens::MacroManager);
    }
    ui::submenu(ui, &t("Apply Macro"), |ui| {
        if apply_macro_menu(ui, &session.macros, requests) {
            chosen = Some(Opens::MacroPalette);
        }
    });
    ui.separator();
    let effects = session.effects();
    let tools = group_menu(ui, (&effects, "Tools"), &session.project, requests);
    if ui::menu_item(ui, &t("Sample Data Import"), None).clicked() {
        choose_sample_data(ui);
    }
    tools.or(chosen)
}

/// Items for `group`'s `effects`; what the chosen one opens.
fn group_menu(
    ui: &mut Ui,
    (effects, group): (&[&'static Effect], &str),
    project: &Project,
    requests: &mut Vec<Request>,
) -> Option<Opens> {
    let listed = effects.iter().copied();
    let listed = listed.filter(|effect| effect.group == group);
    effect_items(ui, listed, project, requests)
}

/// An item for each of the effects `listed`, in order; what the one chosen opens.
fn effect_items(
    ui: &mut Ui,
    listed: impl Iterator<Item = &'static Effect>,
    project: &Project,
    requests: &mut Vec<Request>,
) -> Option<Opens> {
    let mut chosen = None;
    for effect in listed {
        let keys = shown(ui, effect.command, None);
        if ui::menu_item(ui, &translate(effect.name), keys.as_ref()).clicked() {
            chosen = choose(effect, project, requests);
        }
    }
    chosen
}

/// What choosing `effect` in the menu does: an effect without settings applies at once to the
/// selected audio, adding its command to `requests`; any other, or one without audio selected,
/// opens its dialog or the No audio selected message.
/// One without settings that refuses shows why in a message.
pub(super) fn choose(
    effect: &'static Effect,
    project: &Project,
    requests: &mut Vec<Request>,
) -> Option<Opens> {
    let audio = effect.needs_audio(project).is_ok();
    if !effect.fields.is_empty() || !audio {
        return Some(Opens::Effect(effect));
    }
    if (effect.refuses)(project, &Json::Null).is_some() {
        return Some(Opens::Analysis(effect.name, effect.command));
    }
    requests.push((effect.command, Json::Null));
    None
}
