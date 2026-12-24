//! One window for each app. A second start of the same app hands the first one the files it was
//! given, brings that window to the front and ends. A file another app sends therefore lands in
//! the window the person has open, and the app's stored data has one program using it.
//!
//! A tool with a window calls [`window`] before it opens one, and [`Window::asked`] in every
//! frame. A program with its own event loop calls [`claim`].
//!
//! Only a program that can read the app's folder can speak to the first one: it says the token
//! the first one left there. Such a program can also [`call`] the first one: it sends bytes and
//! waits for the bytes the window answers with, which is how the Openware app's assistant works
//! in an app that is open.

use std::fs::File;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use egui::ViewportCommand;

const LOCK: &str = "lock";
const PORT: &str = "port";
const HELLO: &str = "openware-single-v1 ";
const OPEN: &str = "open\t";
/// Before a call's length in bytes. The call follows its line, and its answer comes back alike.
const CALL: &str = "call\t";
const MOST_CALL: u64 = 1024 * 1024 * 1024;
/// How long the first program waits for what a later one says, and how much it reads.
const SAID_WITHIN: Duration = Duration::from_secs(2);
const MOST_SAID: u64 = 256 * 1024;

/// The first program of an app: it holds the app's lock for as long as it lives.
#[derive(Debug)]
pub struct First {
    _lock: File,
}

#[derive(Debug)]
pub enum Claim {
    First(First),
    /// Another program has the app open. It was given the files and asked to show its window.
    Second,
}

fn token() -> io::Result<String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|error| io::Error::other(error.to_string()))?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

/// Writes where the first program listens and its token, for its owner alone to read.
fn leave(file: &Path, port: u16, token: &str) -> io::Result<()> {
    let _ = std::fs::remove_file(file);
    let mut options = File::options();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options
        .open(file)?
        .write_all(format!("{port}\n{token}\n").as_bytes())
}

/// The port and token the first program left.
fn left(file: &Path) -> Option<(u16, String)> {
    let text = std::fs::read_to_string(file).ok()?;
    let mut lines = text.lines();
    let port = lines.next()?.trim().parse().ok()?;
    let token = lines.next()?.trim();
    (token.len() == 64).then(|| (port, token.to_owned()))
}

/// What another program asks of the first one.
enum Said {
    /// To show its window, with files that each came as a line with a whole path.
    Files(Vec<PathBuf>),
    /// To answer these bytes on the same connection.
    Call(Vec<u8>, TcpStream),
}

/// Reads what another program says. None from one that does not say the token first.
fn said(stream: TcpStream, token: &str) -> Option<Said> {
    let _ = stream.set_read_timeout(Some(SAID_WITHIN));
    let answer = stream.try_clone().ok()?;
    let mut reader = BufReader::new(stream.take(MOST_SAID));
    let mut line = String::new();
    reader.read_line(&mut line).ok()?;
    if line.trim_end().strip_prefix(HELLO) != Some(token) {
        return None;
    }
    let mut files = Vec::new();
    loop {
        line.clear();
        if reader
            .read_line(&mut line)
            .ok()
            .filter(|read| *read > 0)
            .is_none()
        {
            return Some(Said::Files(files));
        }
        let line = line.trim_end_matches(['\n', '\r']);
        if let Some(length) = line.strip_prefix(CALL) {
            let length: u64 = length.parse().ok().filter(|length| *length <= MOST_CALL)?;
            reader.get_mut().set_limit(length);
            return Some(Said::Call(exactly(&mut reader, length)?, answer));
        }
        files.extend(
            line.strip_prefix(OPEN)
                .map(PathBuf::from)
                .filter(|file| file.is_absolute()),
        );
    }
}

/// The next `length` bytes, or None when the connection ends before them.
fn exactly(reader: &mut impl Read, length: u64) -> Option<Vec<u8>> {
    let mut bytes = Vec::new();
    reader.take(length).read_to_end(&mut bytes).ok()?;
    (bytes.len() as u64 == length).then_some(bytes)
}

/// Whether a program of the app whose settings are in `folder` is open.
pub fn is_open(folder: &Path) -> bool {
    let lock = File::options().write(true).open(folder.join(LOCK));
    lock.is_ok_and(|lock| lock.try_lock().is_err())
}

/// Asks the open window of the app in `folder` something and waits at most `within` for its
/// answer. An error when it does not answer; `NotConnected` or `ConnectionRefused` when no window
/// is there to be asked.
pub fn call(folder: &Path, asked: &[u8], within: Duration) -> io::Result<Vec<u8>> {
    let closed = || io::Error::new(io::ErrorKind::NotConnected, "the app is not open");
    let (port, token) = left(&folder.join(PORT)).ok_or_else(closed)?;
    let address = ([127, 0, 0, 1], port).into();
    let mut stream = TcpStream::connect_timeout(&address, Duration::from_secs(2))?;
    stream.write_all(format!("{HELLO}{token}\n{CALL}{}\n", asked.len()).as_bytes())?;
    stream.write_all(asked)?;
    stream.set_read_timeout(Some(within))?;
    let mut reader = BufReader::new(stream);
    let mut length = String::new();
    reader.read_line(&mut length)?;
    let silent = || io::Error::other("the app did not answer");
    let length: u64 = length.trim().parse().map_err(|_| silent())?;
    exactly(&mut reader, length.min(MOST_CALL)).ok_or_else(silent)
}

fn tell(folder: &Path, files: &[PathBuf]) {
    let Some((port, token)) = left(&folder.join(PORT)) else {
        return;
    };
    let address = ([127, 0, 0, 1], port).into();
    let Ok(mut stream) = TcpStream::connect_timeout(&address, Duration::from_secs(2)) else {
        return;
    };
    let said: String = files
        .iter()
        .filter_map(|file| file.to_str())
        .filter(|file| !file.contains(['\n', '\r']))
        .map(|file| format!("{OPEN}{file}\n"))
        .collect();
    let _ = stream.write_all(format!("{HELLO}{token}\n{said}show\n").as_bytes());
}

/// Claims the app whose settings are in `folder`. The first program gets `started` called
/// whenever a later one starts, with the files that one was given. A later program's own
/// `files` go to the first. The first program answers no [`call`].
pub fn claim(
    folder: &Path,
    files: &[PathBuf],
    started: impl Fn(Vec<PathBuf>) + Send + 'static,
) -> io::Result<Claim> {
    claim_answering(folder, files, started, |_| None)
}

/// [`claim`] for a window that answers a [`call`]: `answer` gets its bytes, on a thread of its
/// own, and gives the answer's, or None when there is none.
pub fn claim_answering(
    folder: &Path,
    files: &[PathBuf],
    started: impl Fn(Vec<PathBuf>) + Send + 'static,
    answer: impl Fn(Vec<u8>) -> Option<Vec<u8>> + Send + Sync + 'static,
) -> io::Result<Claim> {
    std::fs::create_dir_all(folder)?;
    let lock = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(folder.join(LOCK))?;
    if lock.try_lock().is_err() {
        tell(folder, files);
        return Ok(Claim::Second);
    }
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    let token = token()?;
    leave(&folder.join(PORT), listener.local_addr()?.port(), &token)?;
    std::thread::Builder::new()
        .name("single".to_owned())
        .spawn(move || {
            let answer = Arc::new(answer);
            for stream in listener.incoming().flatten() {
                match said(stream, &token) {
                    Some(Said::Files(files)) => started(files),
                    Some(Said::Call(asked, mut to)) => {
                        let answer = Arc::clone(&answer);
                        std::thread::spawn(move || {
                            if let Some(bytes) = answer(asked) {
                                // The one who asked may have gone meanwhile.
                                let _ = writeln!(to, "{}", bytes.len());
                                let _ = to.write_all(&bytes);
                            }
                        });
                    }
                    None => {}
                }
            }
        })?;
    Ok(Claim::First(First { _lock: lock }))
}

/// A tool's one window, as later starts of the tool reach it.
pub struct Window {
    _first: Option<First>,
    asked: Receiver<Vec<PathBuf>>,
    context: Arc<OnceLock<egui::Context>>,
}

/// Claims `tool` for the window that is about to open. None when a window of the tool is open
/// already: it was given `files` and brought to the front, and this program has nothing left to
/// do. A tool whose folder cannot be written gets a window that no later start reaches.
pub fn window(tool: &str, files: &[PathBuf]) -> Option<Window> {
    window_in(&crate::agent::live::home(tool), files)
}

/// [`window`] for a tool that keeps its files in `folder`.
pub fn window_in(folder: &Path, files: &[PathBuf]) -> Option<Window> {
    let (sender, asked) = mpsc::channel();
    let context = Arc::new(OnceLock::<egui::Context>::new());
    let shown = Arc::clone(&context);
    let claimed = claim(folder, files, move |files| {
        let _ = sender.send(files);
        if let Some(context) = shown.get() {
            context.request_repaint();
        }
    });
    let first = match claimed {
        Ok(Claim::Second) => return None,
        Ok(Claim::First(first)) => Some(first),
        Err(_) => None,
    };
    Some(Window {
        _first: first,
        asked,
        context,
    })
}

impl Window {
    /// What a later start of the tool asked of this window since the last call: the files it was
    /// given, none when it was started without any. The window comes to the front. Call it in
    /// every frame until it gives None.
    pub fn asked(&self, context: &egui::Context) -> Option<Vec<PathBuf>> {
        self.context.get_or_init(|| context.clone());
        let files = self.asked.try_recv().ok()?;
        context.send_viewport_cmd(ViewportCommand::Minimized(false));
        context.send_viewport_cmd(ViewportCommand::Focus);
        Some(files)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::channel;

    fn folder(name: &str) -> PathBuf {
        let folder =
            std::env::temp_dir().join(format!("openware-single-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        folder
    }

    #[test]
    fn the_second_program_shows_the_first_and_the_app_is_free_again_afterwards() {
        let folder = folder("claim");
        let (send, shown) = channel();
        let first = claim(&folder, &[], move |files| {
            let _ = send.send(files);
        })
        .unwrap();
        assert!(matches!(first, Claim::First(_)));
        assert!(matches!(
            claim(&folder, &[], |_| {}).unwrap(),
            Claim::Second
        ));
        assert!(
            shown
                .recv_timeout(Duration::from_secs(3))
                .unwrap()
                .is_empty()
        );

        let song = std::env::temp_dir().join("a song.wav");
        let given = [song.clone(), PathBuf::from("relative.wav")];
        assert!(matches!(
            claim(&folder, &given, |_| {}).unwrap(),
            Claim::Second
        ));
        assert_eq!(shown.recv_timeout(Duration::from_secs(3)).unwrap(), [song]);

        drop(first);
        assert!(matches!(
            claim(&folder, &[], |_| {}).unwrap(),
            Claim::First(_)
        ));
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn an_open_window_answers_a_call_and_a_closed_one_is_an_error() {
        let folder = folder("call");
        let within = Duration::from_secs(5);
        assert!(!is_open(&folder));
        assert!(call(&folder, b"hello", within).is_err());
        let first = claim_answering(
            &folder,
            &[],
            |_| {},
            |asked| (asked != b"quiet").then(|| asked.iter().rev().copied().collect()),
        )
        .unwrap();
        assert!(is_open(&folder));
        let large: Vec<u8> = (0..1_000_000u32).map(|n| (n % 251) as u8).collect();
        let answer = call(&folder, &large, within).unwrap();
        assert!(answer.iter().rev().eq(large.iter()));
        assert_eq!(call(&folder, b"", within).unwrap(), b"");
        assert!(call(&folder, b"quiet", within).is_err());
        drop(first);
        assert!(!is_open(&folder));
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_program_that_does_not_say_the_token_is_not_heard() {
        let folder = folder("token");
        let (send, shown) = channel();
        let _first = claim(&folder, &[], move |files| {
            let _ = send.send(files);
        })
        .unwrap();
        let (port, token) = left(&folder.join(PORT)).unwrap();
        let file = std::env::temp_dir().join("song.wav");
        let say = |hello: &str| {
            let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
            let said = format!("{hello}{OPEN}{}\nshow\n", file.display());
            stream.write_all(said.as_bytes()).unwrap();
        };
        say("");
        say(&format!("{HELLO}{}\n", "0".repeat(64)));
        assert!(shown.recv_timeout(Duration::from_millis(500)).is_err());
        say(&format!("{HELLO}{token}\n"));
        assert_eq!(shown.recv_timeout(Duration::from_secs(3)).unwrap(), [file]);
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn only_the_owner_reads_the_token() {
        use std::os::unix::fs::PermissionsExt;
        let folder = folder("mode");
        let _first = claim(&folder, &[], |_| {}).unwrap();
        let mode = std::fs::metadata(folder.join(PORT)).unwrap().permissions();
        assert_eq!(mode.mode() & 0o777, 0o600);
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_window_takes_what_a_later_start_was_given_and_the_later_start_gets_none() {
        let folder = folder("window");
        let first = window_in(&folder, &[]).unwrap();
        let context = egui::Context::default();
        assert_eq!(first.asked(&context), None);

        let song = std::env::temp_dir().join("song.wav");
        assert!(window_in(&folder, std::slice::from_ref(&song)).is_none());
        let asked = (0..300).find_map(|_| {
            std::thread::sleep(Duration::from_millis(10));
            first.asked(&context)
        });
        assert_eq!(asked, Some(vec![song]));
        assert_eq!(first.asked(&context), None);

        drop(first);
        assert!(window_in(&folder, &[]).is_some());
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
