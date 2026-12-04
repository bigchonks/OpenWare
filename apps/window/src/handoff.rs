//! Files between this app and the other apps on the computer. Files the app was started with,
//! or that another app sent to it while it was open, wait here until the page takes them. A file
//! the page sends to another installed app is written to the app's own folder and that app is
//! started with it (`openware_native::handoff`).

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use openware_native::handoff;
use serde_json::{Value, json};
use wry::http::{Method, Request};

use crate::serve::Served;

/// The largest file the page is given at once.
const MOST_FILE: u64 = 2 * 1024 * 1024 * 1024;

#[derive(Debug)]
struct Waiting {
    id: String,
    file: PathBuf,
}

#[derive(Debug)]
pub struct Handoff {
    app: String,
    /// The app's own folder on this computer, where files it sends are written.
    folder: PathBuf,
    /// Where the Openware app keeps the apps it installed.
    apps: PathBuf,
    waiting: Mutex<Vec<Waiting>>,
    /// Files the page wrote for another app, until it says which app they go to.
    staged: Mutex<Vec<Waiting>>,
}

fn id() -> Option<String> {
    let mut bytes = [0u8; 8];
    getrandom::fill(&mut bytes).ok()?;
    Some(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn name_of(file: &Path) -> String {
    let name = file.file_name().map(|name| name.to_string_lossy());
    name.map_or_else(|| "file".to_owned(), std::borrow::Cow::into_owned)
}

fn encoded(text: &str) -> String {
    url::form_urlencoded::byte_serialize(text.as_bytes()).collect()
}

/// Every value the request's address gives `name`, in order.
fn fields(request: &Request<Vec<u8>>, name: &str) -> Vec<String> {
    let query = request.uri().query().unwrap_or_default();
    let found = url::form_urlencoded::parse(query.as_bytes()).filter(|(key, _)| key == name);
    found
        .map(|(_, value)| value.into_owned())
        .filter(|value| !value.is_empty())
        .collect()
}

fn problem(status: u16, code: &str, message: &str) -> Served {
    Served::problem(status, code, message)
}

impl Handoff {
    pub fn new(app: &str, folder: &Path) -> Self {
        Self::among(app, folder, &handoff::apps_folder())
    }

    /// As `new`, with the installed apps in `apps`.
    pub fn among(app: &str, folder: &Path, apps: &Path) -> Self {
        Self {
            app: app.to_owned(),
            folder: folder.to_owned(),
            apps: apps.to_owned(),
            waiting: Mutex::new(Vec::new()),
            staged: Mutex::new(Vec::new()),
        }
    }

    fn waiting(&self) -> std::sync::MutexGuard<'_, Vec<Waiting>> {
        self.waiting
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// Takes the files the app was given. Only files that are there count. True when any does.
    pub fn give(&self, files: Vec<PathBuf>) -> bool {
        let mut waiting = self.waiting();
        let before = waiting.len();
        for file in files.into_iter().filter(|file| file.is_file()) {
            if let Some(id) = id() {
                waiting.push(Waiting { id, file });
            }
        }
        waiting.len() > before
    }

    fn listed(&self) -> Value {
        let files: Vec<Value> = self
            .waiting()
            .iter()
            .map(|waiting| {
                let size = std::fs::metadata(&waiting.file).map_or(0, |found| found.len());
                json!({"id": waiting.id, "name": name_of(&waiting.file), "size": size})
            })
            .collect();
        json!({ "files": files })
    }

    /// The bytes of a waiting file, which then waits no longer.
    fn taken(&self, id: &str) -> Served {
        let found = {
            let mut waiting = self.waiting();
            let at = waiting.iter().position(|waiting| waiting.id == id);
            at.map(|at| waiting.remove(at))
        };
        let Some(found) = found else {
            return problem(404, "NOT_FOUND", "That file waits no longer");
        };
        let size = std::fs::metadata(&found.file).map_or(u64::MAX, |file| file.len());
        let body = (size <= MOST_FILE)
            .then(|| std::fs::read(&found.file).ok())
            .flatten();
        match body {
            Some(body) => Served {
                status: 200,
                headers: vec![
                    (
                        "Content-Type".to_owned(),
                        "application/octet-stream".to_owned(),
                    ),
                    ("Cache-Control".to_owned(), "no-store".to_owned()),
                    ("X-File-Name".to_owned(), encoded(&name_of(&found.file))),
                ],
                body,
            },
            None => problem(500, "INTERNAL", "The file could not be read"),
        }
    }

    /// The installed apps that open every one of the files named.
    fn targets(&self, names: &[String]) -> Value {
        let names: Vec<&str> = names.iter().map(String::as_str).collect();
        let targets: Vec<Value> = handoff::targets_for_in(&self.apps, &self.app, &names)
            .into_iter()
            .map(|target| json!({"id": target.id, "name": target.name, "project": target.project}))
            .collect();
        json!({ "targets": targets })
    }

    /// Writes one of the page's files on the computer, for an app the page names next.
    fn staged(&self, name: &str, bytes: &[u8]) -> Served {
        let written = handoff::file_in(&self.folder, name)
            .and_then(|file| std::fs::write(&file, bytes).map(|()| file));
        match (written, id()) {
            (Ok(file), Some(id)) => {
                let mut staged = self
                    .staged
                    .lock()
                    .unwrap_or_else(std::sync::PoisonError::into_inner);
                staged.push(Waiting {
                    id: id.clone(),
                    file,
                });
                Served::json(200, &json!({ "id": id }))
            }
            (Err(error), _) => problem(
                500,
                "INTERNAL",
                &format!("The file could not be written: {error}"),
            ),
            (Ok(_), None) => problem(500, "INTERNAL", "The file could not be written"),
        }
    }

    /// Starts the app `target` with the files the page wrote, in the order it names them.
    fn sent(&self, body: &[u8]) -> Served {
        let asked: Option<Value> = serde_json::from_slice(body).ok();
        let target = asked
            .as_ref()
            .and_then(|asked| asked.get("target")?.as_str());
        let ids = asked
            .as_ref()
            .and_then(|asked| asked.get("files")?.as_array());
        let (Some(target), Some(ids)) = (target, ids.filter(|ids| !ids.is_empty())) else {
            return problem(400, "INVALID_REQUEST", "Name the app and the files");
        };
        let files: Option<Vec<PathBuf>> = {
            let staged = self
                .staged
                .lock()
                .unwrap_or_else(std::sync::PoisonError::into_inner);
            let found = |id: &Value| {
                let id = id.as_str()?;
                let file = staged.iter().find(|file| file.id == id)?;
                Some(file.file.clone())
            };
            ids.iter().map(found).collect()
        };
        let Some(files) = files else {
            return problem(400, "INVALID_REQUEST", "A file was not written first");
        };
        let names: Vec<String> = files.iter().map(|file| name_of(file)).collect();
        let names: Vec<&str> = names.iter().map(String::as_str).collect();
        let installed = handoff::targets_for_in(&self.apps, &self.app, &names);
        let Some(target) = installed.into_iter().find(|app| app.id == target) else {
            return problem(404, "NOT_FOUND", "That app is not installed any more");
        };
        let paths: Vec<&Path> = files.iter().map(PathBuf::as_path).collect();
        let started = handoff::send_all(&target, &paths);
        self.staged
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .retain(|file| !files.contains(&file.file));
        match started {
            Ok(()) => Served::json(200, &json!({"ok": true})),
            Err(error) => problem(
                500,
                "INTERNAL",
                &format!("The file could not be sent: {error}"),
            ),
        }
    }

    /// Answers a request for the app's files, where `path` is what follows `/window/`. `None`
    /// when the address is not one of these.
    pub fn answer(&self, path: &str, request: &Request<Vec<u8>>) -> Option<Served> {
        let reads = request.method() == Method::GET;
        let posts = request.method() == Method::POST;
        let names = || fields(request, "name");
        let missing = || problem(400, "INVALID_REQUEST", "The file has no name");
        Some(match path {
            "files" if reads => Served::json(200, &self.listed()),
            "handoff/targets" if reads => match names() {
                named if named.is_empty() => missing(),
                named => Served::json(200, &self.targets(&named)),
            },
            "handoff/files" if posts => match names().first() {
                Some(name) => self.staged(name, request.body()),
                None => missing(),
            },
            "handoff" if posts => self.sent(request.body()),
            _ => match path.strip_prefix("files/") {
                Some(id) if reads => self.taken(id),
                _ => return None,
            },
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!(
            "openware-window-handoff-{}-{name}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        folder
    }

    fn request(method: &str, address: &str, body: &[u8]) -> Request<Vec<u8>> {
        Request::builder()
            .method(method)
            .uri(format!("openware://localhost/window/{address}"))
            .body(body.to_vec())
            .unwrap()
    }

    fn body(served: &Served) -> Value {
        serde_json::from_slice(&served.body).unwrap()
    }

    #[test]
    fn files_the_app_was_given_wait_until_the_page_takes_each_once() {
        let folder = folder("waiting");
        let handoff = Handoff::new("audio-editor", &folder);
        let song = folder.join("My song.wav");
        std::fs::write(&song, b"RIFFdata").unwrap();
        assert!(!handoff.give(vec![folder.join("missing.wav"), folder.clone()]));
        assert!(handoff.give(vec![song, folder.join("missing.wav")]));

        let listed = body(
            &handoff
                .answer("files", &request("GET", "files", b""))
                .unwrap(),
        );
        let files = listed["files"].as_array().unwrap();
        assert_eq!(files.len(), 1);
        assert_eq!(
            (&files[0]["name"], &files[0]["size"]),
            (&json!("My song.wav"), &json!(8))
        );
        let id = files[0]["id"].as_str().unwrap();
        assert_eq!(id.len(), 16);

        let address = format!("files/{id}");
        let taken = handoff
            .answer(&address, &request("GET", &address, b""))
            .unwrap();
        assert_eq!(
            (taken.status, taken.body.as_slice()),
            (200, b"RIFFdata".as_slice())
        );
        assert_eq!(taken.header("X-File-Name"), Some("My+song.wav"));
        let again = handoff
            .answer(&address, &request("GET", &address, b""))
            .unwrap();
        assert_eq!(again.status, 404);
        let listed = body(
            &handoff
                .answer("files", &request("GET", "files", b""))
                .unwrap(),
        );
        assert_eq!(listed["files"], json!([]));
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn the_page_s_files_go_to_an_installed_app_that_opens_them() {
        let folder = folder("send");
        let apps = folder.join("apps");
        let opens = [".wav".to_owned()];
        for (id, name) in [
            ("wave-editor", "Wave editor"),
            ("audio-editor", "Audio editor"),
        ] {
            let app = handoff::Record {
                id,
                name,
                project: id,
                version: "0.1.0",
                opens: &opens,
            };
            handoff::record(&apps.join(id), &app).unwrap();
            std::fs::write(handoff::program_in(&apps, id), b"no program").unwrap();
        }
        let handoff = Handoff::among("audio-editor", &folder, &apps);
        let wave = json!({"targets": [{"id": "wave-editor", "name": "Wave editor", "project": "wave-editor"}]});
        for address in [
            "handoff/targets?name=My%20song.WAV",
            "handoff/targets?name=drums.wav&name=bass.wav",
        ] {
            let asked = request("GET", address, b"");
            let answer = handoff.answer("handoff/targets", &asked).unwrap();
            assert_eq!(body(&answer), wave, "{address}");
        }
        let mixed = request("GET", "handoff/targets?name=a.wav&name=report.pdf", b"");
        let answer = handoff.answer("handoff/targets", &mixed).unwrap();
        assert_eq!(body(&answer)["targets"], json!([]));

        let stage = |name: &str, bytes: &[u8]| {
            let address = format!("handoff/files?name={name}");
            let answer = handoff
                .answer("handoff/files", &request("POST", &address, bytes))
                .unwrap();
            assert_eq!(answer.status, 200);
            body(&answer)["id"].as_str().unwrap().to_owned()
        };
        let (drums, bass) = (
            stage("..%2Fdrums.wav", b"DRUMS"),
            stage("bass.wav", b"BASS"),
        );
        let send = |sent: Value| {
            let asked = request("POST", "handoff", sent.to_string().as_bytes());
            handoff.answer("handoff", &asked).unwrap().status
        };
        assert_eq!(send(json!({"target": "notes", "files": [drums]})), 404);
        assert_eq!(
            send(json!({"target": "audio-editor", "files": [drums]})),
            404
        );
        assert_eq!(
            send(json!({"target": "wave-editor", "files": ["0000"]})),
            400
        );
        assert_eq!(send(json!({"target": "wave-editor", "files": []})), 400);
        assert_eq!(send(json!({"files": [drums]})), 400);
        // The files are written before the app is started, which this stand-in cannot be.
        if std::env::var_os("OPENWARE_HANDOFF_TEST").is_none() {
            assert_eq!(
                send(json!({"target": "wave-editor", "files": [drums, bass]})),
                500
            );
        }
        let mut written: Vec<(String, Vec<u8>)> = std::fs::read_dir(folder.join("handoff"))
            .unwrap()
            .flatten()
            .flat_map(|place| std::fs::read_dir(place.path()).unwrap().flatten())
            .map(|file| (name_of(&file.path()), std::fs::read(file.path()).unwrap()))
            .collect();
        written.sort();
        assert_eq!(
            written,
            [
                ("bass.wav".to_owned(), b"BASS".to_vec()),
                ("drums.wav".to_owned(), b"DRUMS".to_vec())
            ]
        );
        // Once sent, the files are the other app's: the page cannot send them again.
        assert_eq!(send(json!({"target": "wave-editor", "files": [bass]})), 400);
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn only_its_own_addresses_are_answered() {
        let folder = folder("addresses");
        let handoff = Handoff::new("audio-editor", &folder);
        for (method, address) in [
            ("GET", "state"),
            ("POST", "files"),
            ("POST", "files/abc"),
            ("GET", "handoff"),
            ("POST", "handoff/targets?name=a.wav"),
            ("GET", "handoff/files?name=a.wav"),
            ("POST", "updates/check"),
        ] {
            let asked = request(method, address, b"");
            let path = address.split('?').next().unwrap();
            assert!(handoff.answer(path, &asked).is_none(), "{method} {address}");
        }
        let unnamed = handoff.answer("handoff/targets", &request("GET", "handoff/targets", b""));
        assert_eq!(unnamed.unwrap().status, 400);
        let unnamed = handoff.answer("handoff/files", &request("POST", "handoff/files", b"x"));
        assert_eq!(unnamed.unwrap().status, 400);
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
