//! The text file of a macro that Import reads and Export saves: one step on each line, its
//! command and then its arguments as JSON.

use crate::model::macros::{MOST, Macro, Step};
use crate::shared::chosen_files::track_name;
use crate::shared::json::Json;
use openware_native::text::{t, t_with};
use std::{fs, path::Path};

/// The largest macro file Import reads, in bytes.
const LARGEST: u64 = 1 << 20;

/// Import: the name and steps of the macro file chosen in the system's dialog, named after the
/// file; None when no file was chosen.
pub fn import_macro() -> Option<Result<(String, Vec<Step>), String>> {
    let path = rfd::FileDialog::new()
        .set_title(t("Import Macro"))
        .add_filter(t("Text files"), &["txt"])
        .pick_file()?;
    Some(read_macro(&path))
}

/// The name and steps of the macro file at `path`.
fn read_macro(path: &Path) -> Result<(String, Vec<Step>), String> {
    let unreadable =
        |error: std::io::Error| t_with("The macro cannot be read: {error}", &[("error", &error)]);
    if fs::metadata(path).map_err(unreadable)?.len() > LARGEST {
        return Err(t("The file is too large to be a macro."));
    }
    let text = fs::read_to_string(path).map_err(unreadable)?;
    let lines = text.lines().map(str::trim).filter(|line| !line.is_empty());
    let steps: Option<Vec<Step>> = lines.take(MOST).map(read_step).collect();
    let steps = steps.ok_or_else(|| t("The file is not a macro that Export saved."))?;
    let file = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string());
    Ok((track_name(&file.unwrap_or_default()), steps))
}

/// The step a line of a macro file writes: its command, then its arguments, if any.
fn read_step(line: &str) -> Option<Step> {
    let (command, args) = line.split_once(' ').unwrap_or((line, "{}"));
    let args = Json::parse(args).ok()?;
    matches!(args, Json::Object(_)).then(|| Step::new(command, args))
}

/// Export: saves `chosen` as a macro file where the system's dialog says; the problem, if the
/// file cannot be written.
pub fn export_macro(chosen: &Macro) -> Option<String> {
    let path = rfd::FileDialog::new()
        .set_title(t("Export Macro"))
        .add_filter(t("Text files"), &["txt"])
        .set_file_name(format!("{}.txt", chosen.name))
        .save_file()?;
    let line = |step: &Step| format!("{} {}\n", step.command, step.args);
    let text: String = chosen.steps.iter().map(line).collect();
    let written = fs::write(&path, text);
    written
        .err()
        .map(|error| t_with("The macro cannot be saved: {error}", &[("error", &error)]))
}
