//! The files a person opens and saves. A tool asks for them, and reads and writes them by path,
//! through this module only. In a browser a chosen file's path is a name for its contents, which
//! the page holds, and writing to a path chosen for saving hands the person the file.
//!
//! Asking takes time, so it gives a [`Picking`] to look at on later frames:
//!
//! ```no_run
//! use openware_native::files::{self, Ask};
//!
//! let mut picking = files::open(&Ask::new("Import Audio").kind("Audio", &["wav", "flac"]).several());
//! // On each frame, until it answers:
//! for path in picking.poll().unwrap_or_default() {
//!     let audio = files::read(&path);
//! }
//! ```

use std::cell::RefCell;
use std::collections::HashMap;
use std::io;
use std::path::{Path, PathBuf};

#[cfg(target_arch = "wasm32")]
use browser as system;
#[cfg(not(target_arch = "wasm32"))]
use desktop as system;

#[cfg(target_arch = "wasm32")]
mod browser;
#[cfg(not(target_arch = "wasm32"))]
mod desktop;

/// What a file dialog asks for.
#[derive(Clone, Debug, Default)]
pub struct Ask {
    #[cfg_attr(target_arch = "wasm32", expect(dead_code))]
    title: String,
    kinds: Vec<(String, Vec<String>)>,
    /// The name every file is offered under, when files of any kind may be chosen.
    any: Option<String>,
    several: bool,
    folder: Option<PathBuf>,
    name: String,
}

impl Ask {
    /// A dialog with this title, already in the person's language.
    pub fn new(title: impl Into<String>) -> Ask {
        Ask {
            title: title.into(),
            ..Ask::default()
        }
    }

    /// Offers files with these extensions, written without a dot, under this name.
    pub fn kind(mut self, name: impl Into<String>, extensions: &[impl AsRef<str>]) -> Ask {
        let extensions = extensions
            .iter()
            .map(|extension| extension.as_ref().to_owned());
        self.kinds.push((name.into(), extensions.collect()));
        self
    }

    /// Offers every file too, under this name, such as All files, after the kinds. A browser then
    /// takes a file of any kind.
    pub fn any(mut self, name: impl Into<String>) -> Ask {
        self.any = Some(name.into());
        self
    }

    /// Lets the person choose more than one file.
    pub fn several(mut self) -> Ask {
        self.several = true;
        self
    }

    /// Opens the dialog on this folder. A browser has no folders to open it on.
    pub fn starting_in(mut self, folder: impl Into<PathBuf>) -> Ask {
        self.folder = Some(folder.into());
        self
    }

    /// The name [`save`] suggests.
    pub fn named(mut self, name: impl Into<String>) -> Ask {
        self.name = name.into();
        self
    }
}

/// A file dialog the person has not answered yet, or has.
pub struct Picking(system::Picking);

impl Picking {
    /// The chosen paths, once: none when the person chose nothing. None until they answer.
    pub fn poll(&mut self) -> Option<Vec<PathBuf>> {
        self.0.poll()
    }
}

/// Asks for a file to open, or for several.
pub fn open(ask: &Ask) -> Picking {
    Picking(system::open(ask))
}

/// Asks where to save a file. [`write`] to the path then saves it. A browser asks nothing here: it
/// gives the person the file when it is written.
pub fn save(ask: &Ask) -> Picking {
    Picking(system::save(ask))
}

/// Asks for a folder to save several files in. In a browser the person gets each file.
pub fn folder(ask: &Ask) -> Picking {
    Picking(system::folder(ask))
}

thread_local! {
    static ASKED: RefCell<HashMap<&'static str, Picking>> = RefCell::default();
}

/// Keeps a dialog under a name until [`picked`] takes its answer, for code that has nowhere of its
/// own to keep it. A dialog already under that name is given up.
///
/// ```no_run
/// use openware_native::files::{self, Ask};
///
/// // Where the button is:
/// files::ask("labels.import", files::open(&Ask::new("Import Labels")));
/// // Once a frame, where the answer is used:
/// if let Some(paths) = files::picked("labels.import") { /* read them */ }
/// ```
pub fn ask(name: &'static str, picking: Picking) {
    ASKED.with_borrow_mut(|asked| asked.insert(name, picking));
}

/// The paths chosen in the dialog kept under this name, once, when the person has answered and
/// chose something.
pub fn picked(name: &str) -> Option<Vec<PathBuf>> {
    ASKED.with_borrow_mut(|asked| {
        let paths = asked.get_mut(name)?.poll()?;
        asked.remove(name);
        Some(paths).filter(|paths| !paths.is_empty())
    })
}

/// Forgets the dialog kept under this name, as when what asked for it is closed.
pub fn give_up(name: &str) {
    ASKED.with_borrow_mut(|asked| asked.remove(name));
}

/// The contents of a file the person chose or an agent named.
pub fn read(path: impl AsRef<Path>) -> io::Result<Vec<u8>> {
    system::read(path.as_ref())
}

/// The text of a file, which has to be UTF-8.
pub fn read_text(path: impl AsRef<Path>) -> io::Result<String> {
    String::from_utf8(read(path)?)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))
}

/// Saves the contents at a path the person chose or an agent named.
pub fn write(path: impl AsRef<Path>, contents: &[u8]) -> io::Result<()> {
    system::write(path.as_ref(), contents)
}

/// How long a file is, in bytes, to refuse one too large before reading it.
pub fn size(path: impl AsRef<Path>) -> io::Result<u64> {
    system::size(path.as_ref())
}

/// Adds to the end of a file, which is made when it is not there: a log the person's settings
/// name. An installed program only, as a page has no file to go on with.
#[cfg(not(target_arch = "wasm32"))]
pub fn append(path: impl AsRef<Path>, contents: &[u8]) -> io::Result<()> {
    system::append(path.as_ref(), contents)
}

/// Whether there are folders to choose. A browser page has none: there [`folder`] answers at once,
/// each file goes to the person, and a tool leaves out its folder settings.
pub const HAS_FOLDERS: bool = cfg!(not(target_arch = "wasm32"));

/// Whether the path is a folder, which several files can be written into. In a browser that is the
/// path [`folder`] gives and the folders in it.
pub fn is_folder(path: impl AsRef<Path>) -> bool {
    system::is_folder(path.as_ref())
}

/// Makes the folder and those it is in, unless they are there. A browser needs none made.
pub fn create_folder(path: impl AsRef<Path>) -> io::Result<()> {
    system::create_folder(path.as_ref())
}

/// The person's home folder, or the temporary one where the system names none. In a browser, the
/// path [`folder`] gives.
pub fn home() -> PathBuf {
    system::home()
}

/// Holds contents the page gives, and gives the path to read them by.
#[cfg(target_arch = "wasm32")]
pub(crate) fn hold(name: &str, contents: Vec<u8>) -> PathBuf {
    system::hold(name, contents)
}

/// The contents written to a path of the assistant's, which are not kept any longer.
#[cfg(target_arch = "wasm32")]
pub(crate) fn take(path: &Path) -> Option<Vec<u8>> {
    system::take(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn answered(paths: &[&str]) -> Picking {
        Picking(system::Picking::of(Some(
            paths.iter().map(PathBuf::from).collect(),
        )))
    }

    #[test]
    fn a_kept_dialog_gives_its_answer_once() {
        assert_eq!(picked("import"), None);
        ask("import", answered(&["/a", "/b"]));
        assert_eq!(picked("export"), None);
        assert_eq!(picked("import"), Some(vec!["/a".into(), "/b".into()]));
        assert_eq!(picked("import"), None);
    }

    #[test]
    fn a_cancelled_or_given_up_dialog_gives_nothing() {
        ask("import", answered(&[]));
        assert_eq!(picked("import"), None);
        ask("import", answered(&["/a"]));
        give_up("import");
        assert_eq!(picked("import"), None);
        ask("import", answered(&["/a"]));
        ask("import", answered(&["/b"]));
        assert_eq!(picked("import"), Some(vec!["/b".into()]));
    }

    #[test]
    fn a_file_is_read_as_it_was_written() {
        let path = std::env::temp_dir().join(format!("openware-files-{}", std::process::id()));
        write(&path, "Größe".as_bytes()).unwrap();
        assert_eq!(read_text(&path).unwrap(), "Größe");
        write(&path, &[0xff]).unwrap();
        assert_eq!(read(&path).unwrap(), [0xff]);
        assert!(read_text(&path).is_err());
        std::fs::remove_file(&path).unwrap();
        assert!(read(&path).is_err());
    }

    #[test]
    fn a_folder_is_made_with_those_it_is_in_and_a_log_grows() {
        let top = std::env::temp_dir().join(format!("openware-folders-{}", std::process::id()));
        let folder = top.join("a/b");
        assert!(!is_folder(&folder));
        create_folder(&folder).unwrap();
        create_folder(&folder).unwrap();
        assert!(is_folder(&folder));
        let log = folder.join("log");
        append(&log, b"one\n").unwrap();
        append(&log, b"two\n").unwrap();
        assert_eq!(read_text(&log).unwrap(), "one\ntwo\n");
        assert_eq!(size(&log).unwrap(), 8);
        assert!(!is_folder(&log));
        std::fs::remove_dir_all(&top).unwrap();
        assert!(size(&log).is_err());
    }

    #[test]
    fn an_ask_keeps_its_kinds_and_whether_it_takes_any_file() {
        let extensions = ["wav".to_owned()];
        let ask = Ask::new("Open")
            .kind("Audio", &extensions)
            .kind("Text", &["txt"]);
        assert_eq!((ask.kinds.len(), &ask.any), (2, &None));
        assert_eq!(ask.any("All files").any.as_deref(), Some("All files"));
    }
}
