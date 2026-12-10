//! The files a command whose control opens a file dialog is given, each as its name and path.

use crate::shared::json::Json;
use crate::shared::text::translate;
use std::path::PathBuf;

/// The system's file dialog titled `title`, in the language the editor is shown in, opening on
/// `folder` when one is given.
pub fn file_dialog(title: &str, folder: Option<&str>) -> rfd::FileDialog {
    let dialog = rfd::FileDialog::new().set_title(translate(title));
    match folder {
        Some(folder) => dialog.set_directory(folder),
        None => dialog,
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
