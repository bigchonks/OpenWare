//! Files between apps on this computer. An app sends a file it made to another installed Openware
//! app, which starts with that file open. The apps are the ones the Openware app installed: it
//! leaves a record in each app's folder that says which files the app opens.
//!
//! An app that sends a file lists the apps that open it with [`targets`], writes the file where
//! [`file_for`] says, and starts the chosen app with [`send`]. An app receives a file as every
//! program does: it is started with the file's path.

use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, SystemTime};

use serde_json::{Value, json};

/// The Openware app's name, whose folder holds the installed apps.
const OPENWARE: &str = "openware";
const RECORD: &str = "app.json";
const FOLDER: &str = "handoff";
const LONGEST_ID: usize = 40;
const LONGEST_NAME: usize = 120;
/// A file that was sent stays this long, then the next send removes it.
const KEPT: Duration = Duration::from_secs(7 * 24 * 60 * 60);
/// Debug builds write a line to the file this names and start nothing, for the tests: the app's
/// id and each file, with tabs between them.
const TEST_FILE: &str = "OPENWARE_HANDOFF_TEST";

/// An installed app that opens a file.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Target {
    pub id: String,
    pub name: String,
    /// The project the app belongs to, which decides its tile's colour.
    pub project: String,
    program: PathBuf,
}

/// What the Openware app records of an app it installed.
#[derive(Clone, Copy, Debug)]
pub struct Record<'a> {
    pub id: &'a str,
    pub name: &'a str,
    pub project: &'a str,
    pub version: &'a str,
    /// The file name extensions the app opens, such as `.wav`.
    pub opens: &'a [String],
}

fn var(name: &str) -> Option<PathBuf> {
    std::env::var_os(name)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from)
}

/// The folder that holds one folder for each app the Openware app installed, named by the app's
/// id. `OPENWARE_APPS_HOME` names another, for tests.
pub fn apps_folder() -> PathBuf {
    if let Some(folder) = var("OPENWARE_APPS_HOME") {
        return folder;
    }
    let data = if cfg!(windows) {
        var("LOCALAPPDATA")
    } else {
        var("XDG_DATA_HOME").or_else(|| var("HOME").map(|home| home.join(".local/share")))
    };
    data.unwrap_or_else(std::env::temp_dir)
        .join(OPENWARE)
        .join("apps")
}

/// Where an installed app's program is, in its folder among the apps.
pub fn program_in(apps: &Path, id: &str) -> PathBuf {
    let name = format!("{id}{}", std::env::consts::EXE_SUFFIX);
    apps.join(id).join(name)
}

fn is_app_id(id: &str) -> bool {
    let plain = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-';
    id.len() <= LONGEST_ID
        && id.starts_with(|c: char| c.is_ascii_lowercase())
        && id.chars().all(plain)
        && !id.ends_with('-')
        && !id.contains("--")
}

fn is_extension(text: &str) -> bool {
    let plain = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit();
    text.len() >= 2 && text.len() <= 11 && text.starts_with('.') && text.chars().skip(1).all(plain)
}

/// The extension of a file name as the records write it: lower case, with its dot.
fn extension_of(file_name: &str) -> Option<String> {
    let name = file_name.rsplit(['/', '\\']).next()?;
    let (stem, extension) = name.rsplit_once('.')?;
    let extension = format!(".{}", extension.to_ascii_lowercase());
    (!stem.is_empty() && is_extension(&extension)).then_some(extension)
}

/// Writes the record of an installed app into the app's own folder.
pub fn record(folder: &Path, app: &Record<'_>) -> io::Result<()> {
    let opens: Vec<&String> = app.opens.iter().filter(|e| is_extension(e)).collect();
    let said = json!({
        "id": app.id, "name": app.name, "project": app.project,
        "version": app.version, "opens": opens,
    });
    std::fs::create_dir_all(folder)?;
    std::fs::write(folder.join(RECORD), said.to_string())
}

/// The app in `folder` as a target for a file with `extension`, when its record says it opens
/// such files and its program is there.
fn target_in(apps: &Path, folder: &Path, extension: &str) -> Option<Target> {
    let id = folder.file_name()?.to_str().filter(|id| is_app_id(id))?;
    let text = std::fs::read_to_string(folder.join(RECORD)).ok()?;
    let said: Value = serde_json::from_str(&text).ok()?;
    let field = |name: &str| said.get(name).and_then(Value::as_str);
    if field("id") != Some(id) {
        return None;
    }
    let opens = said.get("opens").and_then(Value::as_array)?;
    if !opens.iter().any(|entry| entry.as_str() == Some(extension)) {
        return None;
    }
    let program = program_in(apps, id);
    let one_line = |text: &str| -> String {
        let kept = text.chars().filter(|c| !c.is_control());
        kept.take(LONGEST_NAME)
            .collect::<String>()
            .trim()
            .to_owned()
    };
    let name = field("name").map(one_line).filter(|name| !name.is_empty());
    let project = field("project").map(one_line).filter(|p| !p.is_empty());
    program.is_file().then(|| Target {
        id: id.to_owned(),
        name: name.unwrap_or_else(|| id.to_owned()),
        project: project.unwrap_or_else(|| id.to_owned()),
        program,
    })
}

/// The apps installed in `apps` that open a file named `file_name`, without the app `own`, by
/// name.
pub fn targets_in(apps: &Path, own: &str, file_name: &str) -> Vec<Target> {
    targets_for_in(apps, own, &[file_name])
}

/// The apps installed in `apps` that open every one of the files named, without the app `own`,
/// by name. No files, or one without an extension, gives none.
pub fn targets_for_in(apps: &Path, own: &str, file_names: &[&str]) -> Vec<Target> {
    let extensions: Option<Vec<String>> = file_names.iter().map(|n| extension_of(n)).collect();
    let Some(extensions) = extensions.filter(|found| !found.is_empty()) else {
        return Vec::new();
    };
    let opens_all = |folder: &Path| {
        let mut found = extensions.iter().map(|e| target_in(apps, folder, e));
        let first = found.next().flatten()?;
        found.all(|other| other.is_some()).then_some(first)
    };
    let folders = std::fs::read_dir(apps).into_iter().flatten().flatten();
    let mut found: Vec<Target> = folders
        .filter_map(|entry| opens_all(&entry.path()))
        .filter(|target| target.id != own)
        .collect();
    found.sort_by(|a, b| (a.name.to_lowercase(), &a.id).cmp(&(b.name.to_lowercase(), &b.id)));
    found
}

/// The installed Openware apps that open a file named `file_name`, by name. `own` is the id of the
/// app that asks, which is never among them.
pub fn targets(own: &str, file_name: &str) -> Vec<Target> {
    targets_in(&apps_folder(), own, file_name)
}

/// The installed Openware apps that open every one of the files named, by name: for several files
/// sent at once, such as one for each track.
pub fn targets_for(own: &str, file_names: &[&str]) -> Vec<Target> {
    targets_for_in(&apps_folder(), own, file_names)
}

/// The installed app `id`, when it opens a file named `file_name`.
pub fn target(own: &str, id: &str, file_name: &str) -> Option<Target> {
    let found = targets(own, file_name);
    found.into_iter().find(|target| target.id == id)
}

/// A file name that names nothing outside its folder: the last part of `name`, without control
/// characters and without the characters a system refuses.
fn plain_name(name: &str) -> String {
    let last = name.rsplit(['/', '\\']).next().unwrap_or_default();
    let refused = |c: char| c.is_control() || "<>:\"|?*".contains(c);
    let kept: String = last.chars().filter(|c| !refused(*c)).collect();
    let kept: String = kept
        .trim()
        .trim_matches('.')
        .chars()
        .take(LONGEST_NAME)
        .collect();
    if kept.is_empty() {
        "file".to_owned()
    } else {
        kept
    }
}

fn old(path: &Path) -> bool {
    let changed = std::fs::metadata(path).and_then(|found| found.modified());
    let age = changed
        .ok()
        .and_then(|time| SystemTime::now().duration_since(time).ok());
    age.is_some_and(|age| age > KEPT)
}

/// A new place for a file named `name` under `folder`, each in a folder of its own so that two
/// files of one name never meet. Files sent more than a week ago are removed.
pub fn file_in(folder: &Path, name: &str) -> io::Result<PathBuf> {
    let sent = folder.join(FOLDER);
    std::fs::create_dir_all(&sent)?;
    for earlier in std::fs::read_dir(&sent)?.flatten() {
        if old(&earlier.path()) {
            let _ = std::fs::remove_dir_all(earlier.path());
        }
    }
    let mut bytes = [0u8; 8];
    getrandom::fill(&mut bytes).map_err(|_| io::Error::other("no random numbers"))?;
    let own: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    let place = sent.join(own);
    std::fs::create_dir_all(&place)?;
    Ok(place.join(plain_name(name)))
}

/// New places for several files that go to another app together, in one folder of their own
/// under `folder`. Two files of one name get a number: `drums.wav` and `drums 2.wav`.
pub fn files_in(folder: &Path, names: &[&str]) -> io::Result<Vec<PathBuf>> {
    let Some((first, rest)) = names.split_first() else {
        return Ok(Vec::new());
    };
    let first = file_in(folder, first)?;
    let place = first.parent().map(Path::to_owned).unwrap_or_default();
    let mut taken = vec![first];
    for name in rest {
        let plain = plain_name(name);
        let (stem, extension) = match plain.rsplit_once('.') {
            Some((stem, extension)) if !stem.is_empty() => (stem, format!(".{extension}")),
            _ => (plain.as_str(), String::new()),
        };
        let numbered = (1u32..).map(|number| match number {
            1 => place.join(&plain),
            more => place.join(format!("{stem} {more}{extension}")),
        });
        let free = numbered.take(10_000).find(|path| !taken.contains(path));
        taken.push(free.ok_or_else(|| io::Error::other("too many files of one name"))?);
    }
    Ok(taken)
}

/// Where the app `own` writes several files that it sends to another app together.
pub fn files_for(own: &str, names: &[&str]) -> io::Result<Vec<PathBuf>> {
    files_in(&crate::agent::live::home(own), names)
}

/// Where the app `own` writes a file named `name` that it sends to another app: a new place in
/// the app's own folder on this computer.
pub fn file_for(own: &str, name: &str) -> io::Result<PathBuf> {
    file_in(&crate::agent::live::home(own), name)
}

/// Starts `target` with `file` open. The file stays where it is: the other app reads it there.
pub fn send(target: &Target, file: &Path) -> io::Result<()> {
    send_all(target, &[file])
}

/// Starts `target` with every one of `files` open, in that order: several files in one go, such
/// as one for each track.
pub fn send_all(target: &Target, files: &[&Path]) -> io::Result<()> {
    if files.is_empty() || files.iter().any(|file| !file.is_file()) {
        return Err(io::Error::new(
            io::ErrorKind::NotFound,
            "the file to send is not there",
        ));
    }
    if cfg!(debug_assertions)
        && let Some(log) = var(TEST_FILE)
    {
        let mut log = std::fs::File::options()
            .create(true)
            .append(true)
            .open(log)?;
        let named: Vec<String> = files.iter().map(|f| f.display().to_string()).collect();
        return writeln!(log, "{}\t{}", target.id, named.join("\t"));
    }
    Command::new(&target.program)
        .args(files)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let folder =
            std::env::temp_dir().join(format!("openware-handoff-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        folder
    }

    fn install(apps: &Path, id: &str, name: &str, opens: &[&str]) {
        let opens: Vec<String> = opens.iter().map(|e| (*e).to_owned()).collect();
        let app = Record {
            id,
            name,
            project: id,
            version: "0.1.0",
            opens: &opens,
        };
        record(&apps.join(id), &app).unwrap();
        std::fs::write(program_in(apps, id), b"program").unwrap();
    }

    #[test]
    fn the_apps_that_open_a_file_are_listed_by_name_without_the_one_that_asks() {
        let apps = folder("targets");
        install(&apps, "wave-editor", "Wave editor", &[".wav", ".mp3"]);
        install(&apps, "audio-editor", "audio editor", &[".wav"]);
        install(&apps, "pdf-toolkit", "PDF toolkit", &[".pdf"]);
        install(&apps, "notes", "Notes", &[]);
        let names = |own: &str, file: &str| -> Vec<String> {
            let found = targets_in(&apps, own, file);
            found.into_iter().map(|target| target.id).collect()
        };
        assert_eq!(names("notes", "Song.WAV"), ["audio-editor", "wave-editor"]);
        assert_eq!(names("audio-editor", "song.wav"), ["wave-editor"]);
        assert_eq!(names("notes", "C:\\music\\song.mp3"), ["wave-editor"]);
        assert_eq!(names("notes", "report.pdf"), ["pdf-toolkit"]);
        for none in ["song", "song.", ".wav", "song.flac", "song.wav.exe", ""] {
            assert!(names("notes", none).is_empty(), "{none}");
        }
        let found = targets_in(&apps, "notes", "a.mp3");
        assert_eq!(
            (found[0].name.as_str(), found[0].project.as_str()),
            ("Wave editor", "wave-editor")
        );
        assert_eq!(found[0].program, program_in(&apps, "wave-editor"));
        std::fs::remove_dir_all(&apps).unwrap();
    }

    #[test]
    fn an_app_without_its_program_or_with_another_app_s_record_is_no_target() {
        let apps = folder("broken");
        install(&apps, "wave-editor", "Wave editor", &[".wav"]);
        std::fs::remove_file(program_in(&apps, "wave-editor")).unwrap();
        install(&apps, "other", "Other", &[".wav"]);
        std::fs::rename(apps.join("other"), apps.join("renamed")).unwrap();
        std::fs::create_dir_all(apps.join("Not An Id")).unwrap();
        std::fs::create_dir_all(apps.join("empty")).unwrap();
        std::fs::write(apps.join("empty").join(RECORD), "not json").unwrap();
        assert!(targets_in(&apps, "notes", "song.wav").is_empty());
        assert!(targets_in(&apps.join("missing"), "notes", "song.wav").is_empty());
        std::fs::remove_dir_all(&apps).unwrap();
    }

    #[test]
    fn a_record_keeps_only_extensions() {
        let apps = folder("record");
        install(
            &apps,
            "wave-editor",
            "Wave editor",
            &[".wav", "audio/*", "WAV", ".", ".mp3"],
        );
        let text = std::fs::read_to_string(apps.join("wave-editor").join(RECORD)).unwrap();
        let said: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(said["opens"], json!([".wav", ".mp3"]));
        assert_eq!(said["version"], "0.1.0");
        std::fs::remove_dir_all(&apps).unwrap();
    }

    #[test]
    fn a_file_to_send_gets_a_place_of_its_own_under_a_plain_name() {
        let home = folder("place");
        let first = file_in(&home, "My song.wav").unwrap();
        let second = file_in(&home, "My song.wav").unwrap();
        assert_ne!(first, second);
        assert_eq!(first.file_name().unwrap(), "My song.wav");
        assert!(first.starts_with(home.join(FOLDER)) && first.parent().unwrap().is_dir());
        for (given, kept) in [
            ("../../etc/passwd", "passwd"),
            ("C:\\Users\\a\\mix.wav", "mix.wav"),
            ("a<b>:c.wav", "abc.wav"),
            ("..", "file"),
            ("", "file"),
            ("line\nbreak.wav", "linebreak.wav"),
        ] {
            let place = file_in(&home, given).unwrap();
            assert_eq!(
                place.file_name().unwrap().to_str().unwrap(),
                kept,
                "{given}"
            );
            assert!(place.starts_with(home.join(FOLDER)));
        }
        std::fs::remove_dir_all(&home).unwrap();
    }

    #[test]
    fn several_files_go_together_to_an_app_that_opens_them_all() {
        let apps = folder("several");
        install(&apps, "wave-editor", "Wave editor", &[".wav", ".mp3"]);
        install(&apps, "mp3-only", "MP3 only", &[".mp3"]);
        let ids = |names: &[&str]| -> Vec<String> {
            let found = targets_for_in(&apps, "notes", names);
            found.into_iter().map(|target| target.id).collect()
        };
        assert_eq!(ids(&["a.mp3", "b.MP3"]), ["mp3-only", "wave-editor"]);
        assert_eq!(ids(&["a.mp3", "b.wav"]), ["wave-editor"]);
        assert!(ids(&["a.mp3", "b.flac"]).is_empty());
        assert!(ids(&["a.mp3", "noextension"]).is_empty());
        assert!(ids(&[]).is_empty());

        let places = files_in(
            &apps,
            &["drums.wav", "bass.wav", "drums.wav", "x/drums.wav"],
        )
        .unwrap();
        let names: Vec<&str> = places
            .iter()
            .map(|place| place.file_name().unwrap().to_str().unwrap())
            .collect();
        assert_eq!(
            names,
            ["drums.wav", "bass.wav", "drums 2.wav", "drums 3.wav"]
        );
        let folder = places[0].parent().unwrap();
        assert!(places.iter().all(|place| place.parent().unwrap() == folder));
        assert!(files_in(&apps, &[]).unwrap().is_empty());
        std::fs::remove_dir_all(&apps).unwrap();
    }

    #[test]
    fn sending_needs_the_file_and_a_program_that_starts() {
        let apps = folder("send");
        install(&apps, "wave-editor", "Wave editor", &[".wav"]);
        let target = targets_in(&apps, "notes", "song.wav").remove(0);
        let missing = send(&target, &apps.join("none.wav")).unwrap_err();
        assert_eq!(missing.kind(), io::ErrorKind::NotFound);
        assert_eq!(
            send_all(&target, &[]).unwrap_err().kind(),
            io::ErrorKind::NotFound
        );
        let file = apps.join("song.wav");
        std::fs::write(&file, b"RIFF").unwrap();
        // The stand-in program is no program, so the system refuses to start it.
        if std::env::var_os(TEST_FILE).is_none() {
            assert!(send(&target, &file).is_err());
        }
        std::fs::remove_dir_all(&apps).unwrap();
    }
}
