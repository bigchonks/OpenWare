//! Running a macro's steps on the session's project, one command after another.

use crate::model::macros::Step;
use crate::model::{project::Project, session::Session};
use crate::shared::json::{Json, set};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::{env, fs, path::Path, process};

/// The command of a step that exports the project, as Export Audio does, with the export's
/// options as its arguments.
const EXPORT: &str = "save";

/// The audio formats an export step can save.
const FORMATS: [&str; 6] = ["wav", "aiff", "flac", "mp3", "ogg", "opus"];

/// How many exports of macros this process has made, which names each one's temporary file.
static EXPORTS: AtomicUsize = AtomicUsize::new(0);

/// Runs `steps` on the session's project in order; the files its export steps made, each by its
/// name. A step that needs audio selected acts on all of it when none is. The first step that
/// fails stops the rest and rejects with its problem.
pub fn run_steps(session: &mut Session, steps: &[Step]) -> Result<Vec<(String, Vec<u8>)>, String> {
    let mut made = Vec::new();
    for step in steps {
        if step.command == EXPORT {
            made.push(export(session, &step.args)?);
            continue;
        }
        select_audio_for(session, &step.command);
        let args = resolved(&session.project, step);
        session.run_step(&step.command, &args)?;
    }
    Ok(made)
}

/// Selects all audio when the effect `command` needs some selected and none is.
fn select_audio_for(session: &mut Session, command: &str) {
    let effects = session.effects();
    let effect = effects.iter().find(|effect| effect.command == command);
    let needs_audio = effect.is_some_and(|effect| !effect.generates());
    if needs_audio && !session.project.audio_selected() {
        session.project.select_all();
    }
}

/// The arguments `step` runs with: a select.time step relative to the project's end has its
/// times counted back from there.
fn resolved(project: &Project, step: &Step) -> Json {
    let relative = step.args.get("relativeTo").and_then(Json::as_str);
    if step.command != "select.time" || relative != Some("project-end") {
        return step.args.clone();
    }
    let mut args = step.args.clone();
    let end = project.end();
    for edge in ["start", "end"] {
        let time = args.get(edge).and_then(Json::as_f64).unwrap_or_default();
        set(&mut args, edge, Json::Number((end + time).max(0.0)));
    }
    args
}

/// Exports the project's audio as Export Audio does with the options `options`, named after the
/// project; the file's name and bytes.
fn export(session: &mut Session, options: &Json) -> Result<(String, Vec<u8>), String> {
    let format = options
        .get("format")
        .and_then(Json::as_str)
        .unwrap_or("wav");
    if !FORMATS.contains(&format) {
        return Err(format!("A macro cannot export as {format}."));
    }
    let Json::Object(members) = options else {
        return Err("An export step's arguments are the export's options.".to_string());
    };
    let own = |(key, _): &&(String, Json)| !matches!(key.as_str(), "name" | "split");
    let options = Json::Object(members.iter().filter(own).cloned().collect());
    let count = EXPORTS.fetch_add(1, Ordering::Relaxed);
    let path = env::temp_dir().join(format!("macro-export-{}-{count}", process::id()));
    let path_text = path.to_string_lossy().to_string();
    let args = Json::object([("path", path_text.as_str().into()), ("options", options)]);
    let saved = session.run_step(EXPORT, &args);
    let bytes = fs::read(&path);
    let _ = fs::remove_file(&path);
    let saved = saved?;
    let name = Path::new(saved.as_str().unwrap_or_default()).file_name();
    let name = name.map_or("export".into(), |name| name.to_string_lossy().to_string());
    let bytes = bytes.map_err(|error| format!("The export cannot be read back: {error}"))?;
    Ok((name, bytes))
}
