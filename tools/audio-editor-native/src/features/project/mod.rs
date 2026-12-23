//! Saving the project with everything in it and opening it again; starting a new project and
//! closing this one, asking first what to do with unsaved changes (audio.project).

mod dialog;
#[cfg(test)]
mod tests;

pub use dialog::{Action, Saving, ask_before_closing, carry_out, go_ahead, save_changes_dialog};

use crate::model::{project::Project, recovery, session::Command, session::Session};
use crate::shared::json::Json;
use crate::shared::text::translate;
use eframe::egui::Ui;
use openware_native::{text::t, text::t_with, ui};

/// File > New and File > Close Project, which both leave an empty project in this one window.
/// Then the Recover projects buttons.
pub const COMMANDS: [Command; 5] = [
    Command::new("file.new", start_empty),
    Command::new("file.close", start_empty),
    Command::new("recovery.recover", |p, _| choose(p, "recover")),
    Command::new("recovery.discard", |p, _| choose(p, "discard")),
    Command::new("recovery.skip", |p, _| choose(p, "skip")),
];

/// Replaces the project with an empty one, keeping the clipboard and the noise profile, which last
/// for the session. While there are unsaved changes, `unsaved` says what to do with them as the
/// Save changes? dialog's No (discard) and Cancel (cancel) do; without it, nothing changes and the
/// call rejects with the dialog's question.
fn start_empty(project: &mut Project, args: &Json) -> Result<Json, String> {
    match args.get("unsaved").and_then(Json::as_str) {
        _ if !project.modified => {}
        Some("discard") => {}
        Some("cancel") => return Ok(Json::Null),
        None => return Err(question(project)),
        Some(other) => return Err(format!("{other} is not an answer to Save changes?")),
    }
    let clipboard = project.clipboard.take();
    let noise_profile = project.effects.noise_profile.take();
    *project = Project {
        clipboard,
        ..Project::default()
    };
    project.effects.noise_profile = noise_profile;
    Ok(Json::Null)
}

/// What the Save changes? dialog asks, such as Save changes to tone?
fn question(project: &Project) -> String {
    format!("Save changes to {}?", project.title())
}

/// The question of the Save changes? dialog in the language the editor is shown in.
fn asked(project: &Project) -> String {
    t_with("Save changes to {name}?", &[("name", &project.title())])
}

/// Recover projects buttons and their commands (audio.recovery).
const BUTTONS: [(&str, &str); 3] = [
    ("Recover", "recovery.recover"),
    ("Discard", "recovery.discard"),
    ("Skip", "recovery.skip"),
];

const OFFER: &str = "A project was not saved before the editor last closed. Recover it as it was \
after its last change, discard it, or skip it until the next start?";

/// Applies `choice` to the offered work.
fn choose(project: &mut Project, choice: &str) -> Result<Json, String> {
    if !project.recovering {
        return Err("The Recover projects dialog is not open.".to_string());
    }
    *project = recovery::resolve(choice);
    Ok(Json::Null)
}

/// The dialog while work is offered; Escape skips.
pub fn recover_dialog(ui: &Ui, session: &mut Session) {
    if !session.project.recovering {
        return;
    }
    let answers = BUTTONS.map(|(name, _)| translate(name));
    let answers = answers.each_ref().map(String::as_str);
    let offer = translate(OFFER);
    if let Some(at) = ask(ui, &t("Recover projects"), (&offer, &answers)) {
        let _ = session.run(BUTTONS[at].1, &Json::Null);
    }
}

/// A dialog named `name` asking `question`, with a button for each of `answers`, the first the
/// main one; the index of the one pressed, or of the last when Escape closes the dialog.
fn ask(ui: &Ui, name: &str, (question, answers): (&str, &[&str])) -> Option<usize> {
    let shown = ui::dialog(ui.ctx(), name, |ui| {
        ui.label(question);
        ui.horizontal(|ui| {
            let mut pressed = None;
            for (at, answer) in answers.iter().enumerate() {
                let button = match at {
                    0 => ui::primary_button(ui, answer),
                    _ => ui::button(ui, answer),
                };
                pressed = pressed.or(button.clicked().then_some(at));
            }
            pressed
        })
        .inner
    });
    let cancelled = shown.dismissed.then(|| answers.len().saturating_sub(1));
    shown.inner.or(cancelled)
}
