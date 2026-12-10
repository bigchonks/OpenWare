//! The project's File menu items in the interface, and the Save changes? dialog that asks before
//! New, Open, Close Project or Exit discard unsaved changes.

use super::{ask, asked};
use crate::model::{project::Project, session::Session};
use crate::shared::{chosen_files::file_dialog, json::Json};
use eframe::egui::{Ui, ViewportCommand};
use openware_native::text::{t, t_with};
use std::path::{Path, PathBuf};

/// A File menu item of the project, which the editor carries out.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Action {
    New,
    Open,
    Close,
    Save,
    SaveAs,
    Backup,
    Exit,
}

/// Carries out `action`, with `open` as File > Open's file dialog; then what the Save changes?
/// dialog has to ask about first, if anything. New and Close Project run their commands, which
/// reject with the question while there are unsaved changes.
pub fn carry_out(
    session: &mut Session,
    action: Action,
    ui: &Ui,
    open: fn(&mut Session),
) -> Option<Action> {
    match action {
        Action::New | Action::Close => {
            let asks = session.run(command(action), &Json::Null).is_err();
            session.project.problem = None;
            return asks.then_some(action);
        }
        Action::Open | Action::Exit if session.project.modified => return Some(action),
        Action::Save => _ = save(session),
        Action::SaveAs => _ = save_as(session),
        Action::Backup => backup(session),
        Action::Open | Action::Exit => go_ahead(session, action, ui, open),
    }
    None
}

/// Goes ahead with `action` after the Save changes? dialog, discarding any unsaved changes.
pub fn go_ahead(session: &mut Session, action: Action, ui: &Ui, open: fn(&mut Session)) {
    let discard = Json::object([("unsaved", "discard".into())]);
    if action == Action::Open {
        open(session);
        return;
    }
    let _ = session.run(command(action), &discard);
    if action == Action::Exit {
        ui.ctx().send_viewport_cmd(ViewportCommand::Close);
    }
}

/// The command that empties the project for `action`: File > New's, else Close Project's.
fn command(action: Action) -> &'static str {
    if action == Action::New {
        "file.new"
    } else {
        "file.close"
    }
}

/// While there are unsaved changes, keeps the window open when its close button or the system
/// asks it to close, and asks first as Exit does.
pub fn ask_before_closing(ui: &Ui, project: &Project, asking: &mut Option<Action>) {
    if ui.input(|input| input.viewport().close_requested()) && project.modified {
        ui.ctx().send_viewport_cmd(ViewportCommand::CancelClose);
        *asking = Some(Action::Exit);
    }
}

/// The Save changes? dialog while `asking` names what it asks about; then what to go ahead with:
/// the action asked about after Yes saved the project or after No. Cancel and Escape keep the
/// changes.
pub fn save_changes_dialog(
    ui: &Ui,
    session: &mut Session,
    asking: &mut Option<Action>,
) -> Option<Action> {
    let action = (*asking)?;
    let question = asked(&session.project);
    let answers = [t("Yes"), t("No"), t("Cancel")];
    let answers = answers.each_ref().map(String::as_str);
    let answer = ask(ui, &t("Save changes?"), (&question, &answers))?;
    *asking = None;
    let (yes, no) = (answer == 0, answer == 1);
    (no || yes && save(session)).then_some(action)
}

/// Save Project: to the project's own file, else to one chosen as Save Project As does; whether
/// the project was saved.
fn save(session: &mut Session) -> bool {
    match session.project.path.clone() {
        Some(path) => save_to(session, Path::new(&path)),
        None => save_as(session),
    }
}

/// Save Project As: to the file chosen in the system's save dialog, which the project then keeps.
fn save_as(session: &mut Session) -> bool {
    let chosen = save_dialog(&t("Save Project As"), &session.project);
    chosen.is_some_and(|path| save_to(session, &path))
}

/// Backup Project: a copy in the file chosen, while the project keeps its own file.
fn backup(session: &mut Session) {
    let project = &mut session.project;
    let Some(path) = save_dialog(&t("Backup Project"), project) else {
        return;
    };
    if let Err(error) = std::fs::write(&path, project.to_file()) {
        let problem = t_with(
            "The backup cannot be written: {error}",
            &[("error", &error)],
        );
        project.problem = Some(problem);
    }
}

/// The project file chosen in the system's save dialog titled `title`, on the Save folder of
/// Preferences.
fn save_dialog(title: &str, project: &Project) -> Option<PathBuf> {
    let name = format!("{}.audioproj", project.title());
    let folder = project.preferences.folder("saveFolder");
    let dialog = file_dialog(title, folder).set_file_name(name);
    let dialog = dialog.add_filter(t("Audio projects"), &["audioproj"]);
    dialog
        .save_file()
        .map(|path| path.with_extension("audioproj"))
}

/// Saves the project file to `path` through the session's save; whether it was saved. A problem
/// shows as the project's alert.
fn save_to(session: &mut Session, path: &Path) -> bool {
    let name = path.file_name().map(|name| name.to_string_lossy());
    let name = ("name", name.unwrap_or_default().as_ref().into());
    let options = Json::object([("format", "project".into()), name]);
    let path = ("path", path.to_string_lossy().as_ref().into());
    session
        .run("save", &Json::object([path, ("options", options)]))
        .is_ok()
}
