//! The project's File menu items in the interface, and the Save changes? dialog that asks before
//! New, Open, Close Project or Exit discard unsaved changes.

use super::{ask, asked};
use crate::model::{project::Project, session::Session};
use crate::shared::chosen_files::{Asked, file_dialog};
use crate::shared::json::Json;
use eframe::egui::{Ui, ViewportCommand};
use openware_native::files::{self, Picking};
use openware_native::text::{t, t_with};
use std::path::Path;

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

/// What a save dialog of the project is for.
enum Purpose {
    /// Save Project As, then the action the Save changes? dialog asked about, if it asked.
    Save(Option<Action>),
    Backup,
}

/// The project's save dialog while the person has not answered it.
#[derive(Default)]
pub struct Saving(Option<Asked<Purpose>>);

impl Saving {
    /// Whether an action waits for the project to be saved first.
    pub fn holds_action(&self) -> bool {
        let purpose = self.0.as_ref().map(Asked::purpose);
        matches!(purpose, Some(Purpose::Save(Some(_))))
    }

    /// Saves the project, or its backup, to the file chosen, once it is; then the action to go
    /// ahead with, when the project was saved for one. A dialog that is cancelled saves nothing
    /// and goes ahead with nothing.
    pub fn finish(&mut self, session: &mut Session) -> Option<Action> {
        let (paths, purpose) = Asked::answered(&mut self.0)?;
        let path = paths.first()?.with_extension("audioproj");
        match purpose {
            Purpose::Save(then) => then.filter(|_| save_to(session, &path)),
            Purpose::Backup => {
                back_up(&mut session.project, &path);
                None
            }
        }
    }
}

/// Carries out `action`, with `open` as File > Open's file dialog and
/// `saving` as the project's save dialog; then what the Save changes?
/// dialog has to ask about first, if anything. New and Close Project run their commands, which
/// reject with the question while there are unsaved changes.
pub fn carry_out(
    session: &mut Session,
    action: Action,
    ui: &Ui,
    (open, saving): (fn(&mut Session), &mut Saving),
) -> Option<Action> {
    match action {
        Action::New | Action::Close => {
            let asks = session.run(command(action), &Json::Null).is_err();
            session.project.problem = None;
            return asks.then_some(action);
        }
        Action::Open | Action::Exit if session.project.modified => return Some(action),
        Action::Save => _ = save(session, saving, None),
        Action::SaveAs => save_as(session, saving, None),
        Action::Backup => {
            let picking = save_dialog(&t("Backup Project"), &session.project);
            saving.0 = Some(Asked::new(picking, Purpose::Backup));
        }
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
/// the action asked about after Yes saved the project or after No. While Yes has to ask for a
/// file first, `saving` holds the action. Cancel and Escape keep the changes.
pub fn save_changes_dialog(
    ui: &Ui,
    session: &mut Session,
    asking: &mut Option<Action>,
    saving: &mut Saving,
) -> Option<Action> {
    let action = (*asking)?;
    let question = asked(&session.project);
    let answers = [t("Yes"), t("No"), t("Cancel")];
    let answers = answers.each_ref().map(String::as_str);
    let answer = ask(ui, &t("Save changes?"), (&question, &answers))?;
    *asking = None;
    let (yes, no) = (answer == 0, answer == 1);
    (no || yes && save(session, saving, Some(action))).then_some(action)
}

/// Save Project: to the project's own file, else to one chosen as Save Project As does; whether
/// the project was saved. While a file has to be chosen first it was not yet, and `saving` holds
/// `then`, what to go ahead with.
fn save(session: &mut Session, saving: &mut Saving, then: Option<Action>) -> bool {
    match session.project.path.clone() {
        Some(path) => save_to(session, Path::new(&path)),
        None => {
            save_as(session, saving, then);
            false
        }
    }
}

/// Save Project As: asks for the file, which the project then keeps, in the system's save dialog.
fn save_as(session: &Session, saving: &mut Saving, then: Option<Action>) {
    let picking = save_dialog(&t("Save Project As"), &session.project);
    saving.0 = Some(Asked::new(picking, Purpose::Save(then)));
}

/// Backup Project: a copy in the file at `path`, while the project keeps its own file.
fn back_up(project: &mut Project, path: &Path) {
    if let Err(error) = files::write(path, &project.to_file()) {
        let problem = t_with(
            "The backup cannot be written: {error}",
            &[("error", &error)],
        );
        project.problem = Some(problem);
    }
}

/// The system's save dialog titled `title` for a project file, on the Save folder of
/// Preferences.
fn save_dialog(title: &str, project: &Project) -> Picking {
    let name = format!("{}.audioproj", project.title());
    let folder = project.preferences.folder("saveFolder");
    let ask = file_dialog(title, folder).named(name);
    files::save(&ask.kind(t("Audio projects"), &["audioproj"]))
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
