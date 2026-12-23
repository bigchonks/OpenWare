//! The files a command whose control opens a file dialog is given, each as its name and path.

use crate::shared::json::Json;
use crate::shared::text::translate;
use openware_native::files::{self, Ask, Picking};
use std::path::PathBuf;

/// What a file dialog titled `title` asks, in the language the editor is shown in, opening on
/// `folder` when one is given.
pub fn file_dialog(title: &str, folder: Option<&str>) -> Ask {
    let ask = Ask::new(translate(title));
    match folder {
        Some(folder) => ask.starting_in(folder),
        None => ask,
    }
}

/// The one file chosen in the dialog kept under `name`, once the person has chosen it.
pub fn picked_file(name: &str) -> Option<PathBuf> {
    files::picked(name)?.into_iter().next()
}

/// A file dialog under way, with what its answer is for: a dialog the person cancels gives that
/// back too, unlike one kept under a name.
pub struct Asked<T> {
    picking: Picking,
    purpose: T,
}

impl<T> Asked<T> {
    pub fn new(picking: Picking, purpose: T) -> Asked<T> {
        Asked { picking, purpose }
    }

    /// What the answer is for.
    pub fn purpose(&self) -> &T {
        &self.purpose
    }

    /// The files chosen in the dialog `asked` holds, none when the person cancelled it, with what
    /// they are for, once the person has answered; `asked` is then empty.
    pub fn answered(asked: &mut Option<Asked<T>>) -> Option<(Vec<PathBuf>, T)> {
        let paths = asked.as_mut()?.picking.poll()?;
        Some((paths, asked.take()?.purpose))
    }
}

/// The files of the `files` argument, each given as its name and path.
pub fn files(args: &Json) -> &[Json] {
    args.get("files").map_or(&[][..], Json::as_array)
}

/// A file's name and path.
pub fn name_and_path(file: &Json) -> (&str, &str) {
    let field = |key| file.get(key).and_then(Json::as_str).unwrap_or_default();
    (field("name"), field("path"))
}

/// A track's name: its file's name without the extension.
pub fn track_name(file: &str) -> String {
    match file.rfind('.') {
        Some(dot) if dot > 0 => file[..dot].to_string(),
        _ => file.to_string(),
    }
}

/// The `files` argument of a command whose control opens a file dialog.
pub fn files_argument(paths: &[PathBuf]) -> Json {
    let file = |path: &PathBuf| {
        let name = path
            .file_name()
            .map(|name| name.to_string_lossy())
            .unwrap_or_default();
        Json::object([
            ("name", name.as_ref().into()),
            ("path", path.to_string_lossy().as_ref().into()),
        ])
    };
    Json::object([("files", paths.iter().map(file).collect())])
}
