//! The app a program carries. A browser app's desktop version is this program with a bundle
//! after it in the same file: the shell and the app as the website serves them, and what the
//! release says of the app. `services/platform/src/local/window-bundle.ts` writes the bundle.
//!
//! Layout: every file's bytes, then the index as JSON, then 24 bytes: the index's length and the
//! length of files and index together, each as 8 bytes with the lowest first, and `MAGIC`.

use std::collections::HashMap;
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::Path;
use std::sync::Mutex;

use flate2::read::DeflateDecoder;
use serde_json::Value;

pub const MAGIC: &[u8; 8] = b"OPENWARE";
const TRAILER: u64 = 24;
const FORMAT: u64 = 1;
const MOST_INDEX: u64 = 64 * 1024 * 1024;
const LONGEST_ID: usize = 40;
const LONGEST_NAME: usize = 60;
/// The id of the Openware app, whose bundle holds the shell and no app.
const OPENWARE: &str = "openware";

/// The two origins the program serves, apart from each other as the website's are.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Origin {
    Shell,
    Tool,
}

impl Origin {
    const fn name(self) -> &'static str {
        match self {
            Self::Shell => "shell",
            Self::Tool => "tool",
        }
    }
}

/// The app, as its release entry names it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct App {
    pub id: String,
    pub name: String,
    pub description: String,
    /// The project the app belongs to, which decides its tile's colour.
    pub project: String,
    pub version: String,
    /// Names the app's files, so a new version's are never taken for the old one's.
    pub build: String,
    pub capabilities: Vec<String>,
    pub telemetry_events: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Problem {
    /// The program has no bundle after it: it is the bare desktop window.
    NoApp,
    Damaged(String),
}

#[derive(Debug)]
struct Entry {
    kind: String,
    offset: u64,
    stored: u64,
    size: u64,
    deflated: bool,
}

/// A file of the bundle, before its bytes are read.
#[derive(Clone, Copy, Debug)]
pub struct Found<'a> {
    pub kind: &'a str,
    pub size: u64,
    entry: &'a Entry,
}

#[derive(Debug)]
pub struct Bundle {
    file: Mutex<File>,
    /// Where the files' bytes start in the program's file.
    start: u64,
    app: App,
    shell_headers: Vec<(String, String)>,
    tool_headers: Vec<(String, String)>,
    files: HashMap<(Origin, String), Entry>,
}

fn damaged(what: &str) -> Problem {
    Problem::Damaged(what.to_owned())
}

/// Whether `id` is an id the platform gives an app.
pub fn is_app_id(id: &str) -> bool {
    let plain = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-';
    id.len() <= LONGEST_ID
        && id.starts_with(|c: char| c.is_ascii_lowercase())
        && id.chars().all(plain)
        && !id.ends_with('-')
        && !id.contains("--")
}

fn is_version(text: &str) -> bool {
    let parts: Vec<&str> = text.split('.').collect();
    let number = |part: &&str| {
        (1..=6).contains(&part.len()) && part.bytes().all(|byte| byte.is_ascii_digit())
    };
    parts.len() == 3 && parts.iter().all(number)
}

fn is_build(text: &str) -> bool {
    let hex = |byte: u8| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte);
    text.len() == 32 && text.bytes().all(hex)
}

/// One line of at most 60 characters, as the platform names an app.
fn one_line(text: &str) -> Option<String> {
    let kept: String = text.chars().filter(|c| !c.is_control()).collect();
    let kept: String = kept.trim().chars().take(LONGEST_NAME).collect();
    Some(kept.trim().to_owned()).filter(|kept| !kept.is_empty())
}

fn text(value: &Value, field: &str) -> Option<String> {
    value.get(field)?.as_str().map(str::to_owned)
}

fn texts(value: &Value, field: &str) -> Vec<String> {
    let listed = value.get(field).and_then(Value::as_array);
    let texts = listed.into_iter().flatten().filter_map(Value::as_str);
    texts.map(str::to_owned).collect()
}

fn app_of(index: &Value) -> Result<App, Problem> {
    let app = index.get("app").ok_or_else(|| damaged("it names no app"))?;
    let id = text(app, "id").filter(|id| is_app_id(id));
    let id = id.ok_or_else(|| damaged("its app has no id"))?;
    let version = text(app, "version").filter(|version| is_version(version));
    let build = text(app, "build").filter(|build| is_build(build));
    Ok(App {
        name: text(app, "name")
            .as_deref()
            .and_then(one_line)
            .unwrap_or_else(|| id.clone()),
        description: text(app, "description").unwrap_or_default(),
        project: text(app, "project")
            .as_deref()
            .and_then(one_line)
            .unwrap_or_else(|| id.clone()),
        version: version.ok_or_else(|| damaged("its app has no version"))?,
        build: build.ok_or_else(|| damaged("its app's files have no name"))?,
        capabilities: texts(app, "capabilities"),
        telemetry_events: texts(app, "telemetry_events"),
        id,
    })
}

fn headers_of(index: &Value, origin: Origin) -> Vec<(String, String)> {
    let listed = index
        .get("headers")
        .and_then(|headers| headers.get(origin.name()))
        .and_then(Value::as_object);
    let pairs = listed.into_iter().flatten();
    pairs
        .filter_map(|(name, value)| Some((name.clone(), value.as_str()?.to_owned())))
        .collect()
}

fn entry_of(file: &Value, room: u64) -> Option<((Origin, String), Entry)> {
    let origin = match file.get("origin")?.as_str()? {
        "shell" => Origin::Shell,
        "tool" => Origin::Tool,
        _ => return None,
    };
    let number = |field: &str| file.get(field)?.as_u64();
    let entry = Entry {
        kind: text(file, "type")?,
        offset: number("offset")?,
        stored: number("stored")?,
        size: number("size")?,
        deflated: file.get("deflated")?.as_bool()?,
    };
    let inside = entry.offset.checked_add(entry.stored)? <= room;
    inside.then(|| ((origin, text(file, "path").unwrap_or_default()), entry))
}

fn number_at(bytes: &[u8], at: usize) -> u64 {
    let mut number = [0u8; 8];
    number.copy_from_slice(&bytes[at..at + 8]);
    u64::from_le_bytes(number)
}

impl Bundle {
    /// Reads the bundle at the end of `path`, which stays open: the program's own file may be
    /// replaced by an update while the window still shows this version.
    pub fn open(path: &Path) -> Result<Self, Problem> {
        let unreadable = |error: io::Error| Problem::Damaged(error.to_string());
        let mut file = File::open(path).map_err(unreadable)?;
        let length = file.metadata().map_err(unreadable)?.len();
        if length < TRAILER {
            return Err(Problem::NoApp);
        }
        let mut trailer = [0u8; TRAILER as usize];
        file.seek(SeekFrom::Start(length - TRAILER))
            .and_then(|_| file.read_exact(&mut trailer))
            .map_err(unreadable)?;
        if &trailer[16..] != MAGIC {
            return Err(Problem::NoApp);
        }
        let (index_length, payload) = (number_at(&trailer, 0), number_at(&trailer, 8));
        let fits = index_length <= payload && payload <= length - TRAILER;
        if !fits || index_length > MOST_INDEX {
            return Err(damaged("its lengths do not fit the file"));
        }
        let start = length - TRAILER - payload;
        let room = payload - index_length;
        let mut index = vec![0u8; usize::try_from(index_length).unwrap_or_default()];
        file.seek(SeekFrom::Start(start + room))
            .and_then(|_| file.read_exact(&mut index))
            .map_err(unreadable)?;
        let index: Value =
            serde_json::from_slice(&index).map_err(|_| damaged("its index cannot be read"))?;
        if index.get("format").and_then(Value::as_u64) != Some(FORMAT) {
            return Err(damaged("it is of a kind this program does not know"));
        }
        if text(&index, "system").as_deref() != Some(std::env::consts::OS) {
            return Err(damaged("it was made for another system"));
        }
        let listed = index.get("files").and_then(Value::as_array);
        let listed = listed.ok_or_else(|| damaged("it lists no files"))?;
        let files: Option<HashMap<_, _>> = listed.iter().map(|f| entry_of(f, room)).collect();
        let files = files.ok_or_else(|| damaged("a file of it is listed wrongly"))?;
        let app = app_of(&index)?;
        for origin in [Origin::Shell, Origin::Tool] {
            let shows = origin == Origin::Shell || app.id != OPENWARE;
            if shows && !files.contains_key(&(origin, "index.html".to_owned())) {
                return Err(damaged("a page of it is missing"));
            }
        }
        Ok(Self {
            app,
            shell_headers: headers_of(&index, Origin::Shell),
            tool_headers: headers_of(&index, Origin::Tool),
            file: Mutex::new(file),
            start,
            files,
        })
    }

    /// The bundle of the running program.
    pub fn of_this_program() -> Result<Self, Problem> {
        let exe = std::env::current_exe().map_err(|error| Problem::Damaged(error.to_string()))?;
        Self::open(&exe)
    }

    pub fn app(&self) -> &App {
        &self.app
    }

    /// The headers every answer from `origin` carries, as the website sends them.
    pub fn headers(&self, origin: Origin) -> &[(String, String)] {
        match origin {
            Origin::Shell => &self.shell_headers,
            Origin::Tool => &self.tool_headers,
        }
    }

    pub fn find(&self, origin: Origin, path: &str) -> Option<Found<'_>> {
        let entry = self.files.get(&(origin, path.to_owned()))?;
        Some(Found {
            kind: &entry.kind,
            size: entry.size,
            entry,
        })
    }

    /// The whole file's bytes.
    pub fn read(&self, found: Found<'_>) -> io::Result<Vec<u8>> {
        let entry = found.entry;
        let too_large = || io::Error::other("the file is too large for this computer");
        let mut stored = vec![0u8; usize::try_from(entry.stored).map_err(|_| too_large())?];
        {
            let mut file = self
                .file
                .lock()
                .map_err(|_| io::Error::other("the program's file is not readable"))?;
            file.seek(SeekFrom::Start(self.start + entry.offset))?;
            file.read_exact(&mut stored)?;
        }
        if !entry.deflated {
            return Ok(stored);
        }
        let mut bytes = Vec::with_capacity(usize::try_from(entry.size).map_err(|_| too_large())?);
        DeflateDecoder::new(stored.as_slice())
            .take(entry.size.saturating_add(1))
            .read_to_end(&mut bytes)?;
        if bytes.len() as u64 != entry.size {
            return Err(io::Error::other("the file is not what the bundle lists"));
        }
        Ok(bytes)
    }
}

#[cfg(test)]
pub(crate) mod testing {
    use super::*;
    use flate2::Compression;
    use flate2::write::DeflateEncoder;
    use serde_json::json;
    use std::io::Write;
    use std::path::PathBuf;

    pub const BUILD: &str = "0123456789abcdef0123456789abcdef";

    pub fn app() -> Value {
        json!({
            "id": "pdf-toolkit", "name": "PDF toolkit", "description": "Works on PDF files.",
            "project": "pdf", "version": "0.1.7", "build": BUILD,
            "capabilities": ["files.save", "ui.theme"], "telemetry_events": ["opened"],
        })
    }

    /// The bytes of a bundle with these files, each deflated when its path ends in `.js`.
    pub fn bytes(app: &Value, files: &[(&str, &str, &[u8])]) -> Vec<u8> {
        let (mut blobs, mut listed) = (Vec::new(), Vec::new());
        for (origin, path, data) in files {
            let deflated = path.ends_with(".js");
            let stored = if deflated {
                let mut encoder = DeflateEncoder::new(Vec::new(), Compression::default());
                encoder.write_all(data).unwrap();
                encoder.finish().unwrap()
            } else {
                data.to_vec()
            };
            let kind = if path.ends_with(".html") {
                "text/html; charset=utf-8"
            } else {
                "text/javascript; charset=utf-8"
            };
            listed.push(json!({
                "origin": origin, "path": path, "type": kind, "offset": blobs.len(),
                "stored": stored.len(), "size": data.len(), "deflated": deflated,
            }));
            blobs.extend(stored);
        }
        let index = json!({
            "format": 1, "system": std::env::consts::OS, "app": app,
            "headers": {
                "shell": {"Content-Security-Policy": "default-src 'self'"},
                "tool": {"Access-Control-Allow-Origin": "*"},
            },
            "files": listed,
        })
        .to_string();
        let payload = blobs.len() + index.len();
        blobs.extend(index.as_bytes());
        blobs.extend((index.len() as u64).to_le_bytes());
        blobs.extend((payload as u64).to_le_bytes());
        blobs.extend(MAGIC);
        blobs
    }

    pub fn files() -> Vec<(&'static str, &'static str, &'static [u8])> {
        vec![
            ("shell", "index.html", b"<div id=\"root\"></div>"),
            (
                "shell",
                "assets/app.js",
                b"shell();shell();shell();shell();",
            ),
            ("tool", "index.html", b"<main>app</main>"),
            (
                "tool",
                "assets/tool.js",
                b"tool();tool();tool();tool();tool();",
            ),
        ]
    }

    /// A program file: some bytes that stand for the program, then `bundle`.
    pub fn program(name: &str, bundle: &[u8]) -> PathBuf {
        let path = std::env::temp_dir().join(format!(
            "openware-window-bundle-{}-{name}",
            std::process::id()
        ));
        let mut bytes = b"\x7fELF the program".to_vec();
        bytes.extend(bundle);
        std::fs::write(&path, bytes).unwrap();
        path
    }

    pub fn bundle(name: &str) -> Bundle {
        let path = program(name, &bytes(&app(), &files()));
        let bundle = Bundle::open(&path).unwrap();
        std::fs::remove_file(path).unwrap();
        bundle
    }
}

#[cfg(test)]
mod tests {
    use super::testing::{BUILD, app, bytes, files, program};
    use super::*;
    use serde_json::json;

    fn opened(name: &str, bundle: &[u8]) -> Result<Bundle, Problem> {
        let path = program(name, bundle);
        let found = Bundle::open(&path);
        std::fs::remove_file(path).unwrap();
        found
    }

    #[test]
    fn the_program_s_file_gives_the_app_and_its_files() {
        let bundle = opened("whole", &bytes(&app(), &files())).unwrap();
        let app = bundle.app();
        assert_eq!(
            (app.id.as_str(), app.name.as_str(), app.project.as_str()),
            ("pdf-toolkit", "PDF toolkit", "pdf")
        );
        assert_eq!((app.version.as_str(), app.build.as_str()), ("0.1.7", BUILD));
        assert_eq!(app.capabilities, ["files.save", "ui.theme"]);
        assert_eq!(app.telemetry_events, ["opened"]);
        let page = bundle.find(Origin::Shell, "index.html").unwrap();
        assert_eq!(page.kind, "text/html; charset=utf-8");
        assert_eq!(bundle.read(page).unwrap(), b"<div id=\"root\"></div>");
        let script = bundle.find(Origin::Tool, "assets/tool.js").unwrap();
        assert_eq!(script.size, 35);
        assert_eq!(
            bundle.read(script).unwrap(),
            b"tool();tool();tool();tool();tool();"
        );
        assert!(bundle.find(Origin::Shell, "assets/tool.js").is_none());
        assert!(bundle.find(Origin::Tool, "../index.html").is_none());
        assert_eq!(
            bundle.headers(Origin::Tool),
            [("Access-Control-Allow-Origin".to_owned(), "*".to_owned())]
        );
    }

    #[test]
    fn a_program_without_a_bundle_holds_no_app() {
        assert_eq!(opened("bare", b"").unwrap_err(), Problem::NoApp);
        let path =
            std::env::temp_dir().join(format!("openware-window-short-{}", std::process::id()));
        std::fs::write(&path, b"MZ").unwrap();
        assert_eq!(Bundle::open(&path).unwrap_err(), Problem::NoApp);
        std::fs::remove_file(path).unwrap();
    }

    #[test]
    fn a_bundle_that_does_not_fit_or_names_no_app_is_damaged() {
        let good = bytes(&app(), &files());
        let mut long = good.clone();
        let at = long.len() - 16;
        long[at..at + 8].copy_from_slice(&u64::MAX.to_le_bytes());
        let mut wrong_app = app();
        wrong_app["id"] = json!("../x");
        let mut no_version = app();
        no_version["version"] = json!("1.0");
        let mut no_build = app();
        no_build["build"] = json!("abc");
        let no_page: Vec<_> = files().into_iter().filter(|f| f.0 != "tool").collect();
        for (name, bundle) in [
            ("long", long),
            ("id", bytes(&wrong_app, &files())),
            ("version", bytes(&no_version, &files())),
            ("build", bytes(&no_build, &files())),
            ("page", bytes(&app(), &no_page)),
        ] {
            assert!(
                matches!(opened(name, &bundle), Err(Problem::Damaged(_))),
                "{name}"
            );
        }
    }

    #[test]
    fn the_openware_app_s_bundle_holds_the_shell_alone() {
        let mut openware = app();
        openware["id"] = json!("openware");
        let shell: Vec<_> = files().into_iter().filter(|f| f.0 == "shell").collect();
        let bundle = opened("openware", &bytes(&openware, &shell)).unwrap();
        assert!(bundle.find(Origin::Shell, "index.html").is_some());
        assert!(bundle.find(Origin::Tool, "index.html").is_none());
    }

    #[test]
    fn a_file_listed_outside_the_bundle_is_refused() {
        let text = String::from_utf8_lossy(&bytes(&app(), &files())).into_owned();
        assert!(text.contains("\"offset\":0"));
        let whole = bytes(&app(), &files());
        let index_length = number_at(&whole, whole.len() - 24) as usize;
        let index_start = whole.len() - 24 - index_length;
        let index = String::from_utf8(whole[index_start..whole.len() - 24].to_vec()).unwrap();
        let moved = index.replacen("\"offset\":0", "\"offset\":9", 1);
        assert_eq!(moved.len(), index.len());
        let mut wrong = whole[..index_start].to_vec();
        wrong.extend(moved.as_bytes());
        wrong.extend(&whole[whole.len() - 24..]);
        // The moved file still lies inside, so it opens; one past the end does not.
        assert!(opened("moved", &wrong).is_ok());
        let far = index.replacen("\"offset\":0", "\"offset\":999999999", 1);
        let mut outside = whole[..index_start].to_vec();
        outside.extend(far.as_bytes());
        let payload = (outside.len()) as u64;
        outside.extend((far.len() as u64).to_le_bytes());
        outside.extend(payload.to_le_bytes());
        outside.extend(MAGIC);
        assert!(matches!(
            opened("outside", &outside),
            Err(Problem::Damaged(_))
        ));
    }

    #[test]
    fn app_ids_are_the_platform_s() {
        for id in ["pdf-toolkit", "a", "a1-b2"] {
            assert!(is_app_id(id), "{id}");
        }
        for id in [
            "../x",
            "PDF",
            "a b",
            "",
            "a--b",
            "a-",
            "1a",
            &"a".repeat(41),
        ] {
            assert!(!is_app_id(id), "{id}");
        }
    }
}
