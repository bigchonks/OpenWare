//! The files a later start of the editor hands the open window, such as the audio another app
//! sends: audio files join the project as new tracks, and a project file opens as File > Open
//! opens it.

use crate::features::workspace;
use crate::model::session::{Request, Session};
use eframe::egui::Context;
use openware_native::single::Window;
use std::path::{Path, PathBuf};

/// What the files of one later start ask for: the import of audio files or the open of a
/// project file, or the project file to open once Save changes? is answered, while the project
/// is `modified`. A start without files asks for nothing: the window only comes to the front.
fn asked(files: &[PathBuf], modified: bool) -> (Option<Request>, Option<PathBuf>) {
    let Some(first) = files.first() else {
        return (None, None);
    };
    if !workspace::is_project(first) {
        let import = ("file.import-audio", workspace::files_argument(files));
        return (Some(import), None);
    }
    if modified {
        return (None, Some(first.clone()));
    }
    let open = ("open", workspace::files_argument(&files[..1]));
    (Some(open), None)
}

/// What later starts of the editor asked of `window` since the last frame, as [asked] gives it
/// for each. The window comes to the front.
pub(super) fn take(
    window: &Window,
    context: &Context,
    modified: bool,
) -> (Vec<Request>, Option<PathBuf>) {
    let (mut requests, mut waiting) = (Vec::new(), None);
    while let Some(files) = window.asked(context) {
        let (request, project) = asked(&files, modified);
        requests.extend(request);
        waiting = project.or(waiting);
    }
    (requests, waiting)
}

/// Opens the project file `file`, discarding the project that is open.
pub(super) fn open(session: &mut Session, file: &Path) {
    let files = [file.to_path_buf()];
    let _ = session.run("open", &workspace::files_argument(&files));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn paths(names: &[&str]) -> Vec<PathBuf> {
        let folder = std::env::temp_dir();
        names.iter().map(|name| folder.join(name)).collect()
    }

    #[test]
    fn audio_files_are_imported_and_a_start_without_files_asks_for_nothing() {
        let files = paths(&["tone.wav", "gap.wav"]);
        let (request, waiting) = asked(&files, true);
        let (command, args) = request.unwrap();
        assert_eq!(command, "file.import-audio");
        assert_eq!(args, workspace::files_argument(&files));
        assert_eq!(waiting, None);
        assert_eq!(asked(&[], false), (None, None));
    }

    #[test]
    fn a_project_file_opens_at_once_only_while_nothing_is_unsaved() {
        let files = paths(&["song.audioproj", "tone.wav"]);
        let (request, waiting) = asked(&files, false);
        let first = workspace::files_argument(&files[..1]);
        assert_eq!((request, waiting), (Some(("open", first)), None));
        assert_eq!(asked(&files, true), (None, Some(files[0].clone())));
    }
}
