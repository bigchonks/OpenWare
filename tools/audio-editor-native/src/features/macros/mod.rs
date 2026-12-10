//! Macros (audio.macros): saving a macro's steps, applying a macro to the project as one undo
//! step, and running one on files, which leaves the open project as it was. The Macro Manager
//! and Tools > Apply Macro are their interface.

mod dialog;
mod macro_file;
mod select_command;
mod steps;
#[cfg(test)]
mod tests;

pub use dialog::{MacroManager, apply_macro_menu};

use crate::model::macros::{MOST, Macro, Step};
use crate::model::{project::Project, session::Command, session::Session};
use crate::shared::chosen_files::files;
use crate::shared::json::Json;
use std::{fs, path::PathBuf};
use steps::run_steps;

pub const COMMANDS: [Command; 3] = [
    Command::on_session("tools.apply-macro", apply_macro),
    Command::on_session("macro.save", save_macro),
    Command::on_session("macro.files", macro_files),
];

/// The commands a step cannot run: those that run macros themselves.
const NOT_STEPS: [&str; 4] = [
    "tools.apply-macro",
    "macro.save",
    "macro.files",
    "app.restart",
];

/// Runs the steps of the macro `macro` on the project in order as one undo step, as its item in
/// Tools > Apply Macro does; the files its export steps make go to the macro output folder. A
/// step that fails leaves the project as it was and rejects with its problem.
fn apply_macro(session: &mut Session, args: &Json) -> Result<Json, String> {
    let chosen = chosen_macro(session, args)?;
    let before = session.project.clone();
    let since = session.project.history.current;
    let made = match run_steps(session, &chosen.steps) {
        Ok(made) => made,
        Err(problem) => {
            session.project = before;
            return Err(problem);
        }
    };
    let description = format!("Applied macro {}", chosen.name);
    session
        .project
        .join_steps_since(since, "Apply Macro", description);
    write_files(&session.project, &made)?;
    Ok(Json::Null)
}

/// Saves the macro `name` with the steps `steps`, as New, the Steps list and Save in the Macro
/// Manager do; a macro already of that name gets the new steps.
fn save_macro(session: &mut Session, args: &Json) -> Result<Json, String> {
    let name = args.get("name").and_then(Json::as_str).map(str::trim);
    let name = name.filter(|name| !name.is_empty() && name.len() <= 100);
    let name = name.ok_or("Give the macro a name of up to 100 characters.")?;
    let steps = args.get("steps").ok_or("Give the macro its steps.")?;
    let steps = read_steps(session, steps)?;
    session.macros.save(name, steps)?;
    session.macros.keep();
    Ok(Json::Null)
}

/// Runs the macro `macro` on each of the files `files` in turn, as the Macro Manager's Files
/// does, leaving the open project as it was. The files its export steps make are kept for save
/// with format macro-files; with write true, as the interface asks, they also go into the macro
/// output folder.
fn macro_files(session: &mut Session, args: &Json) -> Result<Json, String> {
    let chosen = chosen_macro(session, args)?;
    let chosen_files = files(args);
    if chosen_files.is_empty() || chosen_files.len() > MOST {
        return Err(format!(
            "Choose from 1 to {MOST} files to run the macro on."
        ));
    }
    let open = std::mem::take(&mut session.project);
    let made = run_on_files(session, &chosen, chosen_files);
    session.project = open;
    session.project.macro_files = made?;
    if args.get("write") == Some(&Json::Bool(true)) {
        write_files(&session.project, &session.project.macro_files)?;
    }
    Ok(Json::Null)
}

/// Opens each of `chosen_files` as a project of its own and runs the steps of `chosen` on it;
/// the files their export steps made.
fn run_on_files(
    session: &mut Session,
    chosen: &Macro,
    chosen_files: &[Json],
) -> Result<Vec<(String, Vec<u8>)>, String> {
    let mut made = Vec::new();
    for file in chosen_files {
        session.project = Project::default();
        let opened = Json::object([("files", Json::Array(vec![file.clone()]))]);
        session.run_step("open", &opened)?;
        made.extend(run_steps(session, &chosen.steps)?);
    }
    Ok(made)
}

/// The macro the `macro` argument chooses by its index in the list.
fn chosen_macro(session: &Session, args: &Json) -> Result<Macro, String> {
    let index = args.get("macro").and_then(Json::as_index);
    let chosen = index.and_then(|index| session.macros.at(index));
    let problem = || "Choose a macro by its index in the Macro Manager's list.".to_string();
    chosen.cloned().ok_or_else(problem)
}

/// The steps the `steps` argument gives, each a command of this build that is not one of
/// NOT_STEPS, with an object of arguments.
fn read_steps(session: &Session, steps: &Json) -> Result<Vec<Step>, String> {
    let Json::Array(steps) = steps else {
        return Err("A macro's steps are a list of {command, args}.".to_string());
    };
    if steps.len() > MOST {
        return Err(format!("A macro holds no more than {MOST} steps."));
    }
    steps.iter().map(|step| read_step(session, step)).collect()
}

/// The step `step` gives, if it is one a macro can run.
fn read_step(session: &Session, step: &Json) -> Result<Step, String> {
    let read = Step::read(step).ok_or("Each step is {command, args}.")?;
    let runs = session.implements(&read.command) && !NOT_STEPS.contains(&read.command.as_str());
    match runs {
        true => Ok(read),
        false => Err(format!("{} cannot be a step of a macro.", read.command)),
    }
}

/// Writes the files `made` into the macro output folder of Preferences > Directories.
fn write_files(project: &Project, made: &[(String, Vec<u8>)]) -> Result<(), String> {
    if made.is_empty() {
        return Ok(());
    }
    let folder = output_folder(project);
    let problem =
        |error: std::io::Error| format!("{} cannot be written: {error}", folder.display());
    fs::create_dir_all(&folder).map_err(problem)?;
    for (name, bytes) in made {
        fs::write(folder.join(name), bytes).map_err(problem)?;
    }
    Ok(())
}

/// The macro output folder of Preferences > Directories, or macro-output in the home folder
/// while it is empty.
fn output_folder(project: &Project) -> PathBuf {
    let chosen = project.preferences.folder("macroOutputFolder");
    let home = || {
        let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"));
        home.map_or_else(std::env::temp_dir, PathBuf::from)
            .join("macro-output")
    };
    chosen.map_or_else(home, PathBuf::from)
}
