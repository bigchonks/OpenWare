//! The text file of a macro that Import reads and Export saves: one step on each line, its
//! command and then its arguments as JSON.

use crate::model::macros::{MOST, Macro, Step};
use crate::shared::chosen_files::{picked_file, track_name};
use crate::shared::json::Json;
use openware_native::files::{self, Ask};
use openware_native::text::{t, t_with};
use std::path::Path;

/// The largest macro file Import reads, in bytes.
const LARGEST: u64 = 1 << 20;

/// The dialogs Import and Export open, by the names they are kept under.
const IMPORT: &str = "macro.import";
const EXPORT: &str = "macro.export";

/// Import: asks for a macro file.
pub fn ask_import() {
    let ask = Ask::new(t("Import Macro")).kind(t("Text files"), &["txt"]);
    files::ask(IMPORT, files::open(&ask));
}

/// The name and steps of the macro file chosen for Import, named after the file; None until one
/// is.
pub fn imported() -> Option<Result<(String, Vec<Step>), String>> {
    Some(read_macro(&picked_file(IMPORT)?))
}

/// Gives up the dialogs still open, as the Macro Manager closes.
pub fn give_up() {
    [IMPORT, EXPORT].into_iter().for_each(files::give_up);
}

/// The name and steps of the macro file at `path`.
fn read_macro(path: &Path) -> Result<(String, Vec<Step>), String> {
    let unreadable =
        |error: std::io::Error| t_with("The macro cannot be read: {error}", &[("error", &error)]);
    if files::size(path).map_err(unreadable)? > LARGEST {
        return Err(t("The file is too large to be a macro."));
    }
    let text = files::read_text(path).map_err(unreadable)?;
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

/// Export: asks where to save the macro called `name`.
pub fn ask_export(name: &str) {
    let ask = Ask::new(t("Export Macro")).kind(t("Text files"), &["txt"]);
    files::ask(EXPORT, files::save(&ask.named(format!("{name}.txt"))));
}

/// Saves `chosen` as the macro file named for Export, once it is; the problem, if the file cannot
/// be written.
pub fn exported(chosen: &Macro) -> Option<String> {
    let path = picked_file(EXPORT)?;
    let line = |step: &Step| format!("{} {}\n", step.command, step.args);
    let text: String = chosen.steps.iter().map(line).collect();
    let written = files::write(&path, text.as_bytes());
    written
        .err()
        .map(|error| t_with("The macro cannot be saved: {error}", &[("error", &error)]))
}
