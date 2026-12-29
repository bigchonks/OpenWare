//! The Openware app's command line against a platform on this computer: the real program, the real
//! requests and real files, with downloads signed by a key of the test's own.

#![cfg(test)]

use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use ed25519_dalek::{Signer, SigningKey};
use openware_desktop::model::folders::Folders;
use openware_desktop::model::session::{Own, Session};
use openware_native::agent::live;
use openware_native::single;
use openware_window::bundle::App;
use openware_window::program::{Program, keep_automatic};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

const OPENWARE: &str = env!("CARGO_BIN_EXE_openware-desktop");
const OS: &str = std::env::consts::OS;
const ARCH: &str = std::env::consts::ARCH;
const WAVE: &str = "wave-editor";
const PDF: &str = "pdf-toolkit";

fn key() -> SigningKey {
    SigningKey::from_bytes(&[7u8; 32])
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// A request the platform got, as far as the accounts service reads one.
#[derive(Clone, Debug)]
struct Asked {
    /// The method and the path, as `POST /api/app/sign-out`.
    route: String,
    authorization: Option<String>,
    origin: Option<String>,
    body: String,
}

/// A platform on this computer that answers each path with the body given for it, and each
/// route of the accounts service with the status and the body given for it.
struct Site {
    url: String,
    files: Arc<Mutex<HashMap<String, Vec<u8>>>>,
    accounts: Arc<Mutex<HashMap<String, (u16, String)>>>,
    asked: Arc<Mutex<Vec<Asked>>>,
}

fn header(head: &str, name: &str) -> Option<String> {
    let lines = head.lines().skip(1).filter_map(|line| line.split_once(':'));
    let mut named = lines.filter(|(key, _)| key.eq_ignore_ascii_case(name));
    named.next().map(|(_, value)| value.trim().to_owned())
}

impl Site {
    fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
        let files: Arc<Mutex<HashMap<String, Vec<u8>>>> = Arc::default();
        let accounts: Arc<Mutex<HashMap<String, (u16, String)>>> = Arc::default();
        let asked: Arc<Mutex<Vec<Asked>>> = Arc::default();
        let served = files.clone();
        let (answers, heard) = (accounts.clone(), asked.clone());
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let mut request = Vec::new();
                let mut byte = [0u8; 1];
                while !request.ends_with(b"\r\n\r\n") && stream.read(&mut byte).unwrap_or(0) == 1 {
                    request.push(byte[0]);
                }
                let line = String::from_utf8_lossy(&request).into_owned();
                let mut words = line.split(' ');
                let method = words.next().unwrap_or_default().to_owned();
                let path = words.next().unwrap_or_default().to_owned();
                let length = header(&line, "Content-Length").and_then(|length| length.parse().ok());
                let mut sent = vec![0u8; length.unwrap_or(0)];
                let _ = stream.read_exact(&mut sent);
                let route = format!("{method} {path}");
                heard.lock().unwrap().push(Asked {
                    route: route.clone(),
                    authorization: header(&line, "Authorization"),
                    origin: header(&line, "Origin"),
                    body: String::from_utf8_lossy(&sent).into_owned(),
                });
                let account = answers.lock().unwrap().get(&route).cloned();
                let body = served.lock().unwrap().get(&path).cloned();
                let (status, body) = match (account, body) {
                    (Some((status, body)), _) => (format!("{status} Answered"), body.into_bytes()),
                    (None, Some(body)) => ("200 OK".to_owned(), body),
                    (None, None) => ("404 Not Found".to_owned(), b"{}".to_vec()),
                };
                let head = format!(
                    "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                let _ = stream.write_all(head.as_bytes());
                let _ = stream.write_all(&body);
            }
        });
        Self {
            url,
            files,
            accounts,
            asked,
        }
    }

    /// Answers a route of the accounts service, such as `GET /api/app/account`, from now on.
    fn answer(&self, route: &str, status: u16, body: Value) {
        let body = if body.is_null() {
            String::new()
        } else {
            body.to_string()
        };
        self.accounts
            .lock()
            .unwrap()
            .insert(route.to_owned(), (status, body));
    }

    /// The requests the route got, oldest first.
    fn asked(&self, route: &str) -> Vec<Asked> {
        let asked = self.asked.lock().unwrap();
        asked.iter().filter(|a| a.route == route).cloned().collect()
    }

    fn serve(&self, path: &str, body: impl Into<Vec<u8>>) {
        self.files
            .lock()
            .unwrap()
            .insert(path.to_owned(), body.into());
    }

    /// A download entry for `bytes`, served at `file` and signed for `version` of the app `id`.
    fn download(&self, id: &str, version: &str, file: &str, bytes: &[u8]) -> Value {
        self.serve(&format!("/{file}"), bytes);
        let sha256 = hex(&Sha256::digest(bytes));
        let message = format!("openware-update-v1\n{id}\n{version}\n{OS}\n{ARCH}\n{sha256}\n");
        let signature = hex(&key().sign(message.as_bytes()).to_bytes());
        json!({"os": OS, "arch": ARCH, "url": format!("{}/{file}", self.url), "size": bytes.len(),
            "sha256": sha256, "signature": signature})
    }

    fn catalog(&self, apps: Value) {
        let body = json!({"environment": "production", "apps": apps});
        self.serve("/releases/apps.json", body.to_string());
    }
}

/// A small program for this system that answers `version` with what `STAND_IN_VERSION` names.
fn program() -> Vec<u8> {
    fs::read(env!("CARGO_BIN_EXE_stand-in")).unwrap()
}

/// The stand-in as a browser app's desktop version: with an app's bundle after it, by which
/// Openware knows it from a native tool. Two builds differ in their bytes.
fn window_program(build: &str) -> Vec<u8> {
    const PAGE: &str = "<main></main>";
    let file = |origin: &str| {
        json!({"origin": origin, "path": "index.html", "type": "text/html", "offset": 0,
            "stored": PAGE.len(), "size": PAGE.len(), "deflated": false})
    };
    let index = json!({
        "format": 1, "system": std::env::consts::OS, "files": [file("shell"), file("tool")],
        "app": {"id": PDF, "name": "PDF toolkit", "version": "0.1.2", "build": "0".repeat(32)},
    })
    .to_string();
    let mut bytes = program();
    bytes.extend(build.as_bytes());
    bytes.extend(PAGE.as_bytes());
    bytes.extend(index.as_bytes());
    for length in [index.len(), PAGE.len() + index.len()] {
        bytes.extend((length as u64).to_le_bytes());
    }
    bytes.extend(b"OPENWARE");
    bytes
}

/// A person's computer in a folder that goes when the test ends, and a platform for it.
struct Computer {
    site: Site,
    root: PathBuf,
    /// The version an installed app gives when it is asked.
    says: Mutex<String>,
}

impl Drop for Computer {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.root);
    }
}

struct Ran {
    code: i32,
    out: String,
    errors: String,
}

impl Ran {
    fn json(&self) -> Value {
        serde_json::from_str(&self.out).unwrap_or_else(|_| panic!("JSON, not {:?}", self.out))
    }
}

impl Computer {
    fn new() -> Self {
        static NEXT: AtomicU32 = AtomicU32::new(0);
        let number = NEXT.fetch_add(1, Ordering::Relaxed);
        let name = format!("openware-desktop-cli-{}-{number}", std::process::id());
        let root = std::env::temp_dir().join(name);
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let computer = Self {
            site: Site::start(),
            root,
            says: Mutex::new("0.2.1".to_owned()),
        };
        computer.settings(&computer.site.url, "0.1.0");
        computer
    }

    /// What the program under test is told in place of what packaging compiles in: its version,
    /// the platform and the key. With a target it opens no browser.
    fn settings(&self, site: &str, version: &str) {
        let settings = json!({
            "version": version,
            "stable": site,
            "preview": "",
            "public_key": hex(key().verifying_key().as_bytes()),
            "target": self.root.join("own-update"),
        });
        fs::write(self.root.join("settings.json"), settings.to_string()).unwrap();
    }

    fn apps(&self) -> PathBuf {
        self.root.join("apps")
    }

    fn menu(&self) -> PathBuf {
        self.root.join("menu")
    }

    fn file(&self, id: &str) -> PathBuf {
        let name = format!("{id}{}", std::env::consts::EXE_SUFFIX);
        self.apps().join(id).join(name)
    }

    fn command(&self, args: &[&str]) -> Command {
        let mut command = Command::new(OPENWARE);
        command
            .args(args)
            .env("OPENWARE_UPDATE_TEST", self.root.join("settings.json"))
            .env("OPENWARE_AGENT_HOME", self.root.join("state"))
            .env("OPENWARE_APPS_HOME", self.apps())
            .env("OPENWARE_MENU_HOME", self.menu())
            .env("OPENWARE_LANGUAGE", "en")
            .env("STAND_IN_STARTED", self.root.join("started"))
            .env("STAND_IN_VERSION", &*self.says.lock().unwrap());
        command
    }

    /// The programs opened so far that noted it: each line has the program's path.
    fn started(&self) -> Vec<String> {
        let noted = fs::read_to_string(self.root.join("started")).unwrap_or_default();
        noted.lines().map(str::to_owned).collect()
    }

    /// The same, once `count` programs have noted it. An opened program is not waited for, so its
    /// note can come after the command that opened it has ended.
    fn started_by_now(&self, count: usize) -> Vec<String> {
        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            let started = self.started();
            if started.len() >= count || Instant::now() >= deadline {
                return started;
            }
            thread::sleep(Duration::from_millis(20));
        }
    }

    /// The channel the installed desktop version of a browser app was last told to follow.
    fn told(&self, id: &str) -> Option<String> {
        fs::read_to_string(self.apps().join(id).join("channel")).ok()
    }

    /// Where the Openware app keeps the person's session.
    fn account_file(&self) -> PathBuf {
        self.root.join("state").join("account.json")
    }

    fn run(&self, args: &[&str]) -> Ran {
        let output = self.command(args).output().unwrap();
        Ran {
            code: output.status.code().unwrap_or(-1),
            out: String::from_utf8_lossy(&output.stdout).into_owned(),
            errors: String::from_utf8_lossy(&output.stderr).into_owned(),
        }
    }

    /// The catalog's entry for the wave editor at `version`, whose download is `bytes`.
    fn wave(&self, version: &str, bytes: &[u8]) -> Value {
        let file = format!("wave-{version}.bin");
        json!({"id": WAVE, "name": "Wave editor", "description": "Edits sound.", "project": "audio",
            "version": version, "page": format!("{}/apps/{WAVE}", self.site.url),
            "changes": [{"version": version, "date": "2026-11-14T18:35:20+00:00", "added": ["Fades"], "fixed": []}],
            "opens": [".wav", ".mp3"],
            "downloads": [self.site.download(WAVE, version, &file, bytes)]})
    }

    fn pdf(&self) -> Value {
        json!({"id": "pdf-toolkit", "name": "PDF toolkit", "description": "Works on PDF files.",
            "project": "pdf-toolkit", "version": "0.1.3",
            "page": format!("{}/apps/pdf-toolkit", self.site.url),
            "open": format!("{}/t/pdf-toolkit", self.site.url), "changes": [], "downloads": []})
    }

    /// The catalog's entry for the PDF toolkit with a desktop version: the app at `version` in a
    /// window of its own, whose download is `bytes`.
    fn pdf_desktop(&self, version: &str, bytes: &[u8]) -> Value {
        let mut pdf = self.pdf();
        let file = format!("pdf-{version}.bin");
        pdf["version"] = json!(version);
        pdf["downloads"] = json!([self.site.download(PDF, version, &file, bytes)]);
        pdf
    }

    /// The app with this id in what `list --json` prints.
    fn listed(&self, id: &str) -> Value {
        let listed = self.run(&["list", "--json"]);
        assert_eq!(listed.code, 0, "{}{}", listed.out, listed.errors);
        let apps = listed.json()["apps"].as_array().cloned().unwrap();
        let found = apps.into_iter().find(|app| app["id"] == id);
        found.unwrap_or_else(|| panic!("{id} in {}", listed.out))
    }
}

fn result(ran: &Ran) -> Value {
    ran.json()["results"][0].clone()
}

#[test]
fn list_shows_every_app_of_the_platform_and_where_it_stands() {
    let computer = Computer::new();
    let escape = json!({"id": "../escape", "name": "Escape", "version": "1.0.0", "downloads": []});
    let elsewhere = json!({"id": "plan-editor", "name": "Plan editor", "version": "0.4.0",
        "downloads": [{"os": "plan9", "arch": ARCH, "url": "https://openware.example/plan", "size": 9,
            "sha256": "0".repeat(64)}]});
    // A browser app whose desktop version is for another system stays a browser app here.
    let mut sheets = computer.pdf();
    sheets["id"] = json!("sheet-editor");
    sheets["downloads"] = json!([elsewhere["downloads"][0].clone()]);
    let wave = computer.wave("0.2.1", b"\x7fELF wave");
    computer
        .site
        .catalog(json!([wave, computer.pdf(), elsewhere, sheets, escape]));

    let listed = computer.run(&["list", "--json"]);
    assert_eq!(listed.code, 0, "{}", listed.errors);
    let document = listed.json();
    assert_eq!(document["channel"], "stable");
    let apps = document["apps"].as_array().unwrap();
    let ids: Vec<_> = apps.iter().map(|app| app["id"].as_str().unwrap()).collect();
    assert_eq!(ids, [WAVE, "pdf-toolkit", "plan-editor", "sheet-editor"]);
    assert_eq!(
        apps[0],
        json!({"id": WAVE, "name": "Wave editor", "kind": "desktop",
        "state": "available", "installed": null, "version": "0.2.1",
        "installable": true, "size": 9, "file": null})
    );
    assert_eq!(
        (&apps[1]["kind"], &apps[1]["state"]),
        (&json!("browser"), &json!("browser"))
    );
    // Without a desktop version for this computer, a browser app only opens in the browser.
    assert_eq!(apps[1]["installable"], false);
    assert_eq!(apps[2]["state"], "elsewhere");
    assert_eq!(
        (&apps[3]["kind"], &apps[3]["state"], &apps[3]["installable"]),
        (&json!("browser"), &json!("browser"), &json!(false))
    );

    let text = computer.run(&["list"]);
    assert_eq!(text.code, 0);
    let lines: Vec<_> = text.out.lines().collect();
    assert_eq!(lines.len(), 4, "{}", text.out);
    assert!(
        lines[0].starts_with(WAVE) && lines[0].contains("not installed"),
        "{}",
        lines[0]
    );
    assert!(lines[0].ends_with("Wave editor"), "{}", lines[0]);
}

#[test]
fn install_puts_the_verified_program_in_the_apps_folder_and_the_menu() {
    let computer = Computer::new();
    let bytes = program();
    computer
        .site
        .catalog(json!([computer.wave("0.2.1", &bytes), computer.pdf()]));

    let installed = computer.run(&["install", WAVE, "--json"]);
    assert_eq!(installed.code, 0, "{}{}", installed.out, installed.errors);
    assert_eq!(
        result(&installed),
        json!({"id": WAVE, "ok": true, "version": "0.2.1"})
    );
    let file = computer.file(WAVE);
    assert_eq!(fs::read(&file).unwrap(), bytes);
    // Beside the program is the record other apps find it by when they have a file for it.
    assert_eq!(fs::read_dir(file.parent().unwrap()).unwrap().count(), 2);
    let record = fs::read_to_string(file.parent().unwrap().join("app.json")).unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(&record).unwrap(),
        json!({"id": WAVE, "name": "Wave editor", "project": "audio", "version": "0.2.1",
            "opens": [".wav", ".mp3"]})
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(
            fs::metadata(&file).unwrap().permissions().mode() & 0o111,
            0o111
        );
        let entry =
            fs::read_to_string(computer.menu().join("openware-wave-editor.desktop")).unwrap();
        assert!(entry.contains("Name=Wave editor\n"), "{entry}");
        assert!(
            entry.contains(&format!("Exec=\"{}\" %F\n", file.display())),
            "{entry}"
        );
    }

    let app = computer.listed(WAVE);
    assert_eq!(
        (&app["state"], &app["installed"]),
        (&json!("installed"), &json!("0.2.1"))
    );
    assert_eq!(app["file"], json!(file.to_string_lossy()));

    let again = computer.run(&["install", WAVE]);
    assert_eq!(again.code, 1);
    assert!(
        again.out.contains("already the newest version"),
        "{}",
        again.out
    );
    let browser = computer.run(&["install", "pdf-toolkit", "--json"]);
    assert_eq!(browser.code, 1);
    assert_eq!(result(&browser)["ok"], false);
    let why = result(&browser)["problem"].as_str().unwrap().to_owned();
    assert!(why.contains("desktop version cannot be installed"), "{why}");
    let unknown = computer.run(&["install", "no-such-app"]);
    assert_eq!(unknown.code, 1);
    assert!(
        unknown.out.contains("no app with the id no-such-app"),
        "{}",
        unknown.out
    );
}

#[test]
fn update_installs_the_newer_version_the_platform_offers() {
    let computer = Computer::new();
    let older = program();
    computer
        .site
        .catalog(json!([computer.wave("0.2.1", &older)]));
    assert_eq!(computer.run(&["install", WAVE]).code, 0);
    let nothing = computer.run(&["update"]);
    assert_eq!(nothing.code, 0);
    assert!(nothing.out.contains("newest version"), "{}", nothing.out);

    let newer = [older.as_slice(), b"0.2.2"].concat();
    computer
        .site
        .catalog(json!([computer.wave("0.2.2", &newer)]));
    let app = computer.listed(WAVE);
    assert_eq!(
        (&app["state"], &app["installed"]),
        (&json!("update"), &json!("0.2.1"))
    );
    assert_eq!(app["version"], "0.2.2");

    let updated = computer.run(&["update", "--json"]);
    assert_eq!(updated.code, 0, "{}{}", updated.out, updated.errors);
    assert_eq!(
        result(&updated),
        json!({"id": WAVE, "ok": true, "version": "0.2.2"})
    );
    assert_eq!(fs::read(computer.file(WAVE)).unwrap(), newer);
    assert_eq!(computer.listed(WAVE)["state"], "installed");
}

#[test]
fn an_app_that_updated_itself_is_asked_which_version_it_now_is() {
    let computer = Computer::new();
    let bytes = program();
    computer
        .site
        .catalog(json!([computer.wave("0.2.1", &bytes)]));
    assert_eq!(computer.run(&["install", WAVE]).code, 0);

    // The app replaces its own program, as its Software Update does.
    fs::write(computer.file(WAVE), [bytes.as_slice(), b"self"].concat()).unwrap();
    *computer.says.lock().unwrap() = "0.2.7".to_owned();
    let app = computer.listed(WAVE);
    assert_eq!(
        (&app["state"], &app["installed"]),
        (&json!("installed"), &json!("0.2.7"))
    );

    // A program that cannot say its version is offered the platform's again.
    fs::write(computer.file(WAVE), b"no longer a program").unwrap();
    let app = computer.listed(WAVE);
    assert_eq!(
        (&app["state"], &app["installed"]),
        (&json!("update"), &Value::Null)
    );
}

#[test]
fn uninstall_removes_the_program_its_folder_and_its_menu_entry() {
    let computer = Computer::new();
    computer
        .site
        .catalog(json!([computer.wave("0.2.1", &program())]));
    assert_eq!(computer.run(&["install", WAVE]).code, 0);
    let folder = computer.apps().join(WAVE);
    fs::write(folder.join("wave-editor.download-1"), b"left over").unwrap();

    // Removing needs no platform.
    computer.settings("http://127.0.0.1:9", "0.1.0");
    let removed = computer.run(&["uninstall", WAVE, "--json"]);
    assert_eq!(removed.code, 0, "{}{}", removed.out, removed.errors);
    assert_eq!(result(&removed)["ok"], true);
    assert!(!folder.exists());
    let entries = fs::read_dir(computer.menu())
        .map(Iterator::count)
        .unwrap_or(0);
    assert_eq!(entries, 0);

    let again = computer.run(&["uninstall", WAVE]);
    assert_eq!(again.code, 1);
    computer.settings(&computer.site.url, "0.1.0");
    assert_eq!(computer.listed(WAVE)["state"], "available");
}

#[test]
fn a_download_the_owner_did_not_sign_for_the_app_is_never_installed() {
    let computer = Computer::new();
    let bytes = program();
    let mut wave = computer.wave("0.2.1", &bytes);
    wave["downloads"][0] = computer
        .site
        .download("another-app", "0.2.1", "wave.bin", &bytes);
    computer.site.catalog(json!([wave]));
    let refused = computer.run(&["install", WAVE, "--json"]);
    assert_eq!(refused.code, 1);
    assert!(
        result(&refused)["problem"]
            .as_str()
            .unwrap()
            .contains("not signed")
    );
    assert!(!computer.file(WAVE).exists());

    let mut tampered = computer.wave("0.2.1", &bytes);
    computer
        .site
        .serve("/wave-0.2.1.bin", [bytes.as_slice(), b"!"].concat());
    tampered["downloads"][0]["url"] = json!(format!("{}/wave-0.2.1.bin", computer.site.url));
    computer.site.catalog(json!([tampered]));
    let refused = computer.run(&["install", WAVE, "--json"]);
    assert_eq!(refused.code, 1, "{}", refused.out);
    assert!(!computer.file(WAVE).exists());
    assert_eq!(computer.listed(WAVE)["state"], "available");
}

#[test]
fn a_platform_that_cannot_be_reached_is_a_problem_and_installed_apps_still_open() {
    let computer = Computer::new();
    computer
        .site
        .catalog(json!([computer.wave("0.2.1", &program()), computer.pdf()]));
    assert_eq!(computer.run(&["install", WAVE]).code, 0);
    let browser = computer.run(&["open", "pdf-toolkit", "--json"]);
    assert_eq!(browser.code, 0, "{}{}", browser.out, browser.errors);

    computer.settings("http://127.0.0.1:9", "0.1.0");
    let listed = computer.run(&["list", "--json"]);
    assert_eq!(listed.code, 1);
    assert!(
        listed.json()["problem"]
            .as_str()
            .unwrap()
            .contains("could not be reached")
    );
    let opened = computer.run(&["open", WAVE, "--json"]);
    assert_eq!(opened.code, 0, "{}{}", opened.out, opened.errors);
    assert_eq!(
        result(&opened),
        json!({"id": WAVE, "ok": true, "version": null})
    );
    let absent = computer.run(&["open", "pdf-toolkit"]);
    assert_eq!(absent.code, 1);
}

#[test]
fn the_platform_s_last_answer_is_kept_and_lists_the_apps_until_it_answers_again() {
    let computer = Computer::new();
    computer.site.catalog(json!([computer.pdf()]));
    let kept = computer.root.join("state").join("catalog-stable.json");
    assert!(!kept.exists());
    assert_eq!(computer.listed(PDF)["state"], "browser");
    let answer: Value = serde_json::from_str(&fs::read_to_string(&kept).unwrap()).unwrap();
    assert_eq!(answer["site"], computer.site.url);
    assert!(answer["body"].as_str().unwrap().contains(PDF));

    // An answer that is no catalog is a problem, and does not take the place of the kept one.
    computer.site.serve("/releases/apps.json", "not a catalog");
    assert_eq!(computer.run(&["list", "--json"]).code, 1);
    let opened = computer.run(&["open", PDF, "--json"]);
    assert_eq!(opened.code, 0, "{}{}", opened.out, opened.errors);
    assert_eq!(result(&opened)["ok"], true);

    computer.site.catalog(json!([]));
    assert_eq!(computer.run(&["list", "--json"]).code, 0);
    computer.site.serve("/releases/apps.json", "not a catalog");
    assert_eq!(computer.run(&["open", PDF]).code, 1);
}

#[test]
fn a_browser_app_s_desktop_version_is_installed_and_opens_in_its_window() {
    let computer = Computer::new();
    let bytes = window_program("0.1.2");
    computer
        .site
        .catalog(json!([computer.pdf_desktop("0.1.2", &bytes)]));

    let app = computer.listed(PDF);
    assert_eq!(
        (&app["kind"], &app["state"], &app["installable"]),
        (&json!("browser"), &json!("browser"), &json!(true))
    );
    assert_eq!(
        (&app["version"], &app["size"]),
        (&json!("0.1.2"), &json!(bytes.len()))
    );
    // Not installed, it still opens in the browser, which starts no program.
    assert_eq!(computer.run(&["open", PDF]).code, 0);
    assert!(computer.started().is_empty());

    let installed = computer.run(&["install", PDF, "--json"]);
    assert_eq!(installed.code, 0, "{}{}", installed.out, installed.errors);
    assert_eq!(
        result(&installed),
        json!({"id": PDF, "ok": true, "version": "0.1.2"})
    );
    let file = computer.file(PDF);
    assert_eq!(fs::read(&file).unwrap(), bytes);
    // The program was told the channel the Openware app follows, and drew its icon.
    assert_eq!(computer.told(PDF).as_deref(), Some("stable"));
    let folder = file.parent().unwrap();
    let icon = folder.join(if cfg!(windows) {
        "icon.ico"
    } else {
        "icon.png"
    });
    assert_eq!(fs::read(&icon).unwrap(), b"icon");
    assert_eq!(
        fs::read_to_string(folder.join("updates")).unwrap(),
        "automatic"
    );
    assert_eq!(fs::read_dir(folder).unwrap().count(), 5);
    #[cfg(unix)]
    {
        let entry =
            fs::read_to_string(computer.menu().join("openware-pdf-toolkit.desktop")).unwrap();
        assert!(entry.contains("Name=PDF toolkit\n"), "{entry}");
        assert!(
            entry.contains(&format!("Exec=\"{}\"\n", file.display())),
            "{entry}"
        );
        assert!(
            entry.contains(&format!("Icon={}\n", icon.display())),
            "{entry}"
        );
        assert!(
            entry.contains("StartupWMClass=openware-pdf-toolkit\n"),
            "{entry}"
        );
    }

    let app = computer.listed(PDF);
    assert_eq!(
        (&app["kind"], &app["state"], &app["installed"]),
        (&json!("browser"), &json!("installed"), &json!("0.1.2"))
    );
    assert_eq!(app["file"], json!(file.to_string_lossy()));
    let text = computer.run(&["list"]);
    assert!(
        text.out.contains("0.1.2") && text.out.contains("installed"),
        "{}",
        text.out
    );
    let again = computer.run(&["install", PDF]);
    assert_eq!(again.code, 1);
    assert!(
        again.out.contains("already the newest version"),
        "{}",
        again.out
    );

    // Installed, it opens in its window, also when the platform cannot be reached.
    let opened = computer.run(&["open", PDF, "--json"]);
    assert_eq!(opened.code, 0, "{}{}", opened.out, opened.errors);
    computer.settings("http://127.0.0.1:9", "0.1.0");
    assert_eq!(computer.run(&["open", PDF]).code, 0);
    let started = computer.started_by_now(2);
    assert_eq!(started.len(), 2, "{started:?}");
    assert!(
        started
            .iter()
            .all(|line| line.trim() == file.to_string_lossy())
    );
}

#[test]
fn a_browser_app_s_desktop_version_is_updated_and_removed_as_a_desktop_app_is() {
    let computer = Computer::new();
    let older = window_program("0.1.2");
    let catalog = |version: &str, bytes: &[u8]| {
        let wave = computer.wave("0.2.1", &program());
        computer
            .site
            .catalog(json!([wave, computer.pdf_desktop(version, bytes)]));
    };
    catalog("0.1.2", &older);
    assert_eq!(computer.run(&["install", PDF, WAVE]).code, 0);
    // A desktop app chooses its channel itself: only the browser app's window is told one.
    assert_eq!(computer.told(PDF).as_deref(), Some("stable"));
    assert_eq!(computer.told(WAVE), None);
    let nothing = computer.run(&["update"]);
    assert_eq!(nothing.code, 0);
    assert!(nothing.out.contains("newest version"), "{}", nothing.out);

    let newer = window_program("0.1.3");
    catalog("0.1.3", &newer);
    let app = computer.listed(PDF);
    assert_eq!(
        (&app["state"], &app["installed"], &app["version"]),
        (&json!("update"), &json!("0.1.2"), &json!("0.1.3"))
    );
    assert_eq!(computer.listed(WAVE)["state"], "installed");
    // An update on another channel tells the program that channel.
    let settings = json!({
        "version": "0.1.0",
        "stable": "",
        "preview": computer.site.url,
        "public_key": hex(key().verifying_key().as_bytes()),
        "target": computer.root.join("own-update"),
    });
    fs::write(computer.root.join("settings.json"), settings.to_string()).unwrap();
    let updated = computer.run(&["update", "--channel", "preview", "--json"]);
    assert_eq!(updated.code, 0, "{}{}", updated.out, updated.errors);
    assert_eq!(
        updated.json()["results"],
        json!([{"id": PDF, "ok": true, "version": "0.1.3"}])
    );
    assert_eq!(fs::read(computer.file(PDF)).unwrap(), newer);
    assert_eq!(computer.told(PDF).as_deref(), Some("preview"));
    computer.settings(&computer.site.url, "0.1.0");
    assert_eq!(computer.listed(PDF)["state"], "installed");

    // An older version on the platform, as after a rollback, changes nothing here.
    catalog("0.1.1", &older);
    assert_eq!(computer.listed(PDF)["state"], "installed");

    let folder = computer.apps().join(PDF);
    let removed = computer.run(&["uninstall", PDF, "--json"]);
    assert_eq!(removed.code, 0, "{}{}", removed.out, removed.errors);
    assert!(!folder.exists());
    assert!(
        !computer
            .menu()
            .join("openware-pdf-toolkit.desktop")
            .exists()
    );
    assert!(computer.file(WAVE).exists());
    let app = computer.listed(PDF);
    assert_eq!(
        (&app["state"], &app["installable"]),
        (&json!("browser"), &json!(true))
    );
}

#[test]
fn a_desktop_version_the_owner_did_not_sign_for_the_app_is_never_installed() {
    let computer = Computer::new();
    let bytes = window_program("0.1.2");
    let mut pdf = computer.pdf_desktop("0.1.2", &bytes);
    // Signed as another app, and for another version of this one.
    for (id, version) in [("another-app", "0.1.2"), (PDF, "0.1.1")] {
        pdf["downloads"][0] = computer.site.download(id, version, "pdf.bin", &bytes);
        computer.site.catalog(json!([pdf]));
        let refused = computer.run(&["install", PDF, "--json"]);
        assert_eq!(refused.code, 1, "{}", refused.out);
        let why = result(&refused)["problem"].as_str().unwrap().to_owned();
        assert!(why.contains("not signed"), "{why}");
        assert!(!computer.file(PDF).exists());
    }

    computer
        .site
        .catalog(json!([computer.pdf_desktop("0.1.2", &bytes)]));
    computer
        .site
        .serve("/pdf-0.1.2.bin", [bytes.as_slice(), b"!"].concat());
    let refused = computer.run(&["install", PDF, "--json"]);
    assert_eq!(refused.code, 1, "{}", refused.out);
    assert!(!computer.file(PDF).exists());
    assert_eq!(computer.told(PDF), None);
    assert_eq!(computer.listed(PDF)["state"], "browser");

    // An unsigned desktop version is not offered at all.
    let mut unsigned = computer.pdf_desktop("0.1.2", &bytes);
    let download = unsigned["downloads"][0].as_object_mut().unwrap();
    download.remove("signature");
    computer.site.catalog(json!([unsigned]));
    assert_eq!(computer.listed(PDF)["installable"], false);
    let refused = computer.run(&["install", PDF]);
    assert_eq!(refused.code, 1);
    assert!(
        refused.out.contains("desktop version cannot be installed"),
        "{}",
        refused.out
    );
}

#[cfg(target_os = "linux")]
#[test]
fn a_window_that_cannot_start_is_kept_and_the_person_is_told_what_it_needs() {
    let computer = Computer::new();
    computer.site.catalog(json!([
        computer.pdf_desktop("0.1.2", &window_program("0.1.2"))
    ]));
    // The stand-in says no version, as a window without its system library says nothing.
    let silent = |args: &[&str]| {
        let mut command = computer.command(args);
        let output = command.env_remove("STAND_IN_VERSION").output().unwrap();
        (
            output.status.code().unwrap_or(-1),
            String::from_utf8_lossy(&output.stdout).into_owned(),
        )
    };
    let (code, out) = silent(&["install", PDF, "--json"]);
    assert_eq!(code, 0, "{out}");
    let installed: Value = serde_json::from_str(&out).unwrap();
    let notice = installed["results"][0]["notice"].as_str().unwrap();
    assert!(
        notice.contains("WebKitGTK 4.1") && notice.contains("libwebkit2gtk-4.1-0"),
        "{notice}"
    );
    assert_eq!(installed["results"][0]["ok"], true);
    assert_eq!(computer.listed(PDF)["state"], "installed");

    assert_eq!(computer.run(&["uninstall", PDF]).code, 0);
    let (code, out) = silent(&["install", PDF]);
    assert_eq!(code, 0, "{out}");
    let lines: Vec<_> = out.lines().collect();
    assert_eq!(lines.len(), 2, "{out}");
    assert!(lines[1].starts_with("pdf-toolkit: This app needs WebKitGTK 4.1."));
}

#[test]
fn the_command_line_names_its_modes_and_refuses_what_makes_no_sense() {
    let computer = Computer::new();
    let version = computer.run(&["version"]);
    assert_eq!((version.code, version.out.trim()), (0, "0.1.0"));
    let help = computer.run(&["--help"]);
    assert!(
        help.out.contains("openware uninstall APP..."),
        "{}",
        help.out
    );
    let wrong = computer.run(&["install"]);
    assert_eq!(wrong.code, 2);
    assert!(
        wrong.errors.contains("Name the app to install."),
        "{}",
        wrong.errors
    );
    assert!(wrong.out.is_empty());
}

/// A `sign-in` that waits for the browser, which the test plays.
struct SignIn {
    child: Child,
    /// The stream the address was printed on, with what follows it still to read.
    printed: Box<dyn BufRead>,
    address: String,
}

impl SignIn {
    /// Starts `sign-in` and reads the address the program asks the browser to open. With
    /// `--json` the address is on the error stream.
    fn start(computer: &Computer, json: bool) -> Self {
        let args: &[&str] = if json {
            &["sign-in", "--json"]
        } else {
            &["sign-in"]
        };
        let mut child = computer
            .command(args)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        let mut printed: Box<dyn BufRead> = if json {
            Box::new(BufReader::new(child.stderr.take().unwrap()))
        } else {
            Box::new(BufReader::new(child.stdout.take().unwrap()))
        };
        let mut address = String::new();
        while !address.starts_with("http") {
            address.clear();
            assert_ne!(printed.read_line(&mut address).unwrap(), 0, "no address");
        }
        Self {
            child,
            printed,
            address: address.trim().to_owned(),
        }
    }

    /// A part of the address's query, as the website reads it.
    fn part(&self, name: &str) -> String {
        let query = self.address.split_once('?').unwrap().1;
        let pairs = query.split('&').filter_map(|pair| pair.split_once('='));
        let mut values = pairs.filter(|(key, _)| *key == name);
        values.next().unwrap().1.to_owned()
    }

    /// The browser asks the program for `target`, and gets the head of an answer.
    fn browser(&self, target: &str) -> String {
        let port: u16 = self.part("port").parse().unwrap();
        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        write!(
            stream,
            "GET {target} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n"
        )
        .unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).unwrap();
        answer
    }

    /// The browser comes back with `query` and this sign-in's state.
    fn comes_back(&self, query: &str) -> String {
        self.browser(&format!("/?{query}&state={}", self.part("state")))
    }

    fn waiting(&mut self) -> bool {
        self.child.try_wait().unwrap().is_none()
    }

    /// What the program printed after the address, on that stream and on the other, and its
    /// exit code.
    fn end(mut self) -> (i32, String, String) {
        let mut printed = String::new();
        self.printed.read_to_string(&mut printed).unwrap();
        let output = self.child.wait_with_output().unwrap();
        let other = [output.stdout, output.stderr].concat();
        let other = String::from_utf8_lossy(&other).into_owned();
        (output.status.code().unwrap_or(-1), printed, other)
    }
}

fn grace() -> Value {
    json!({"id": "u1", "displayName": "Grace Hopper", "plan": "free"})
}

/// Signs in as the person of `grace`, with the session token `token`.
fn signed_in(computer: &Computer, token: &str) {
    let session = json!({"token": token, "user": grace()});
    computer
        .site
        .answer("POST /api/auth/app/token", 200, session);
    let sign_in = SignIn::start(computer, false);
    sign_in.comes_back("code=the-code");
    assert_eq!(sign_in.end().0, 0);
}

#[test]
fn sign_in_trades_the_browser_s_code_for_a_session_only_the_person_reads() {
    let computer = Computer::new();
    let site = &computer.site;
    site.answer(
        "POST /api/auth/app/token",
        200,
        json!({"token": "tok-1", "user": grace()}),
    );
    let mut sign_in = SignIn::start(&computer, false);
    let page = format!("{}/account/app?challenge=", site.url);
    assert!(sign_in.address.starts_with(&page), "{}", sign_in.address);
    let (challenge, state) = (sign_in.part("challenge"), sign_in.part("state"));
    let lower_hex = |text: &str| {
        text.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    };
    assert!(
        challenge.len() == 64 && lower_hex(&challenge),
        "{challenge}"
    );
    assert!(state.len() == 32 && lower_hex(&state), "{state}");
    let device = sign_in.part("device");
    assert!(!device.is_empty() && device.len() <= 64 * 9, "{device}");
    let unreserved = |b: u8| b.is_ascii_alphanumeric() || b"-._~%".contains(&b);
    assert!(device.bytes().all(unreserved), "{device}");

    // Another page of this computer cannot end the sign-in: it does not know the state.
    for other in ["/?code=stolen&state=0000", "/favicon.ico", "/?code=stolen"] {
        assert!(
            sign_in.browser(other).starts_with("HTTP/1.1 400"),
            "{other}"
        );
    }
    assert!(sign_in.waiting());
    assert!(site.asked("POST /api/auth/app/token").is_empty());
    assert!(!computer.account_file().exists());

    let answer = sign_in.comes_back("code=the-code");
    assert!(answer.starts_with("HTTP/1.1 302"), "{answer}");
    let done = format!("Location: {}/account/app/done\r\n", site.url);
    assert!(answer.contains(&done), "{answer}");
    let (code, printed, other) = sign_in.end();
    assert_eq!(code, 0, "{printed}{other}");
    assert!(
        printed.contains("Signed in as Grace Hopper (Free)."),
        "{printed}"
    );

    let trades = site.asked("POST /api/auth/app/token");
    assert_eq!(trades.len(), 1);
    let sent: Value = serde_json::from_str(&trades[0].body).unwrap();
    assert_eq!(sent["code"], "the-code");
    let verifier = sent["verifier"].as_str().unwrap();
    assert!(verifier.len() == 64 && lower_hex(verifier), "{verifier}");
    assert_eq!(hex(&Sha256::digest(verifier.as_bytes())), challenge);
    assert_eq!(trades[0].origin, None, "the program is no page of a site");

    let kept: Value =
        serde_json::from_str(&fs::read_to_string(computer.account_file()).unwrap()).unwrap();
    let expected = json!({"site": site.url, "token": "tok-1", "user": grace(), "email": null});
    assert_eq!(kept, expected);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = fs::metadata(computer.account_file())
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o600, "only the person reads the session");
    }

    let again = computer.run(&["sign-in"]);
    assert_eq!(again.code, 1);
    assert!(
        again.out.contains("Grace Hopper is already signed in"),
        "{}",
        again.out
    );
}

#[test]
fn account_says_who_is_signed_in_and_sign_out_ends_the_session() {
    let computer = Computer::new();
    let site = &computer.site;
    let nobody = computer.run(&["account", "--json"]);
    assert_eq!(nobody.code, 1);
    assert_eq!(nobody.json()["signedIn"], false);
    assert!(site.asked("GET /api/app/account").is_empty());
    assert_eq!(computer.run(&["sign-out"]).code, 1);

    signed_in(&computer, "tok-2");
    let renamed = json!({"id": "u1", "displayName": "Grace B. Hopper", "plan": "openware"});
    let account = json!({"user": renamed, "email": "grace@example.com"});
    site.answer("GET /api/app/account", 200, account);
    let who = computer.run(&["account", "--json"]);
    assert_eq!(who.code, 0, "{}{}", who.out, who.errors);
    let document = who.json();
    assert_eq!(document["signedIn"], true);
    assert_eq!(document["user"], renamed);
    assert_eq!(document["email"], "grace@example.com");
    let asked = site.asked("GET /api/app/account");
    assert_eq!(asked[0].authorization.as_deref(), Some("Bearer tok-2"));
    let kept: Value =
        serde_json::from_str(&fs::read_to_string(computer.account_file()).unwrap()).unwrap();
    assert_eq!(
        kept["user"], renamed,
        "what the service says is kept for the next start"
    );
    assert_eq!(kept["email"], "grace@example.com");
    let text = computer.run(&["account"]);
    assert_eq!(
        text.out.trim(),
        "Grace B. Hopper (Openware), grace@example.com"
    );

    site.answer("POST /api/app/sign-out", 204, Value::Null);
    let out = computer.run(&["sign-out", "--json"]);
    assert_eq!(out.code, 0, "{}{}", out.out, out.errors);
    assert_eq!(out.json(), json!({"ok": true, "told": true}));
    let ended = site.asked("POST /api/app/sign-out");
    assert_eq!(ended.len(), 1);
    assert_eq!(ended[0].authorization.as_deref(), Some("Bearer tok-2"));
    assert!(!computer.account_file().exists());
    let after = computer.run(&["account"]);
    assert_eq!(after.code, 1);
    assert_eq!(after.out.trim(), "Nobody is signed in.");
}

#[test]
fn a_sign_in_cancelled_in_the_browser_or_refused_by_the_service_keeps_nothing() {
    let computer = Computer::new();
    let site = &computer.site;
    let sign_in = SignIn::start(&computer, false);
    let answer = sign_in.comes_back("error=cancelled");
    let cancelled = format!("Location: {}/account/app/cancelled\r\n", site.url);
    assert!(
        answer.starts_with("HTTP/1.1 302") && answer.contains(&cancelled),
        "{answer}"
    );
    let (code, printed, _) = sign_in.end();
    assert_eq!(code, 1);
    assert!(
        printed.contains("Sign-in was cancelled in the browser."),
        "{printed}"
    );
    assert!(site.asked("POST /api/auth/app/token").is_empty());

    let refusal =
        json!({"error": {"code": "INVALID_REQUEST", "message": "That code is not valid"}});
    site.answer("POST /api/auth/app/token", 400, refusal);
    let sign_in = SignIn::start(&computer, true);
    let answer = sign_in.comes_back("code=used-before");
    let failed = format!("Location: {}/account/app/failed\r\n", site.url);
    assert!(
        answer.starts_with("HTTP/1.1 302") && answer.contains(&failed),
        "{answer}"
    );
    let (code, _, other) = sign_in.end();
    assert_eq!(code, 1);
    let document: Value = serde_json::from_str(other.trim()).unwrap_or_else(|_| panic!("{other}"));
    assert_eq!(document["ok"], false);
    let problem = document["problem"].as_str().unwrap();
    assert_eq!(
        problem,
        "Sign-in could not be completed: That code is not valid."
    );

    // An answer that names no session is no session either.
    site.answer(
        "POST /api/auth/app/token",
        200,
        json!({"token": "", "user": grace()}),
    );
    let sign_in = SignIn::start(&computer, false);
    assert!(sign_in.comes_back("code=the-code").contains(&failed));
    assert_eq!(sign_in.end().0, 1);
    assert!(!computer.account_file().exists());
    assert_eq!(computer.run(&["account"]).code, 1);
}

#[test]
fn a_session_the_service_ended_is_forgotten_and_one_it_cannot_be_asked_about_is_kept() {
    let computer = Computer::new();
    let site = &computer.site;
    signed_in(&computer, "tok-3");

    // The service has no answer: the session stays, and so does who it belongs to.
    site.answer("GET /api/app/account", 503, json!({}));
    let kept = computer.run(&["account", "--json"]);
    assert_eq!(kept.code, 0, "{}{}", kept.out, kept.errors);
    assert_eq!(kept.json()["user"], grace());
    assert!(computer.account_file().exists());

    site.answer(
        "GET /api/app/account",
        401,
        json!({"error": {"code": "SIGNED_OUT", "message": "Sign in first"}}),
    );
    let ended = computer.run(&["account"]);
    assert_eq!(ended.code, 1);
    assert_eq!(
        ended.out.trim(),
        "Your Openware session ended. Sign in again."
    );
    assert!(!computer.account_file().exists());

    // A platform that cannot be reached at all: the app works offline, signed in.
    let nowhere = "http://127.0.0.1:9";
    computer.settings(nowhere, "0.1.0");
    let session = json!({"site": nowhere, "token": "tok-4", "user": grace(), "email": null});
    fs::write(computer.account_file(), session.to_string()).unwrap();
    let offline = computer.run(&["account", "--json"]);
    assert_eq!(offline.code, 0, "{}{}", offline.out, offline.errors);
    assert_eq!(offline.json()["user"], grace());
    assert!(computer.account_file().exists());
    let out = computer.run(&["sign-out", "--json"]);
    assert_eq!(out.code, 0);
    assert_eq!(out.json(), json!({"ok": true, "told": false}));
    assert!(
        !computer.account_file().exists(),
        "signed out here all the same"
    );

    // A session of a site this build was not made for is never used.
    let elsewhere = json!({"site": site.url, "token": "tok-5", "user": grace(), "email": null});
    fs::write(computer.account_file(), elsewhere.to_string()).unwrap();
    let before = site.asked("GET /api/app/account").len();
    assert_eq!(computer.run(&["account"]).code, 1);
    assert_eq!(site.asked("GET /api/app/account").len(), before);
}

/// What the window does beside its page, in a process of its own: the settings that stand in for
/// packaging are read from the environment once. Says what is installed after each turn, one line
/// of JSON each. Without its variable this is no test.
#[test]
fn a_window_that_tends_the_apps() {
    let Some(said) = std::env::var_os("TEND_TEST") else {
        return;
    };
    let folders = Folders::of_person();
    let open = single::claim(&live::home("openware-window").join(PDF), &[], |_| {}).unwrap();
    assert!(matches!(open, single::Claim::First(_)));
    let session = Session::open(folders, || {});
    let mut lines = Vec::new();
    let mut note = |session: &Session| {
        let view = session.view();
        let rows = view.rows.iter();
        let installed: HashMap<_, _> = rows.map(|row| (&row.id, &row.installed)).collect();
        let ready = match &view.own {
            Own::Ready(version) => json!(version),
            Own::Available(_) => json!("available"),
            _ => Value::Null,
        };
        lines.push(json!({"apps": installed, "own": ready, "failures": view.failures}).to_string());
    };
    let asked = std::env::var_os("TEND_ASK").is_some();
    session.set_automatic(!asked);
    session.refresh().unwrap();
    session.keep_current();
    note(&session);
    drop(open);
    session.keep_current();
    note(&session);
    // The platform names the same version of Openware again: it is installed already.
    session.refresh().unwrap();
    session.keep_current();
    note(&session);
    session.tell_automatic();
    // Asked for, the new version is installed if it was not, and starts.
    assert_eq!(session.update_own(), Ok(true));
    fs::write(said, lines.join("\n")).unwrap();
}

/// An app that was downloaded by itself, in a process of its own as above: what it says of its
/// updates after each look, and how often it wanted to start again.
#[test]
fn an_app_that_tends_itself() {
    let Some(said) = std::env::var_os("ALONE_TEST") else {
        return;
    };
    let folder = std::env::temp_dir().join(format!("openware-alone-{}", std::process::id()));
    let app = App {
        id: PDF.to_owned(),
        name: "PDF toolkit".to_owned(),
        description: String::new(),
        project: PDF.to_owned(),
        version: "0.1.2".to_owned(),
        build: "0".repeat(32),
        capabilities: Vec::new(),
        telemetry_events: Vec::new(),
    };
    if std::env::var_os("TEND_ASK").is_some() {
        keep_automatic(&folder, false).unwrap();
    }
    let restarts = Arc::new(AtomicU32::new(0));
    let counted = Arc::clone(&restarts);
    let count = move || {
        counted.fetch_add(1, Ordering::Relaxed);
    };
    let program = Arc::new(Program::new(&app, &folder, || {}, count));
    let mut lines = Vec::new();
    let mut note = |wanted: u32| {
        let deadline = Instant::now() + Duration::from_secs(20);
        let busy = || {
            program.state()["updates"]["state"] != "idle"
                || restarts.load(Ordering::Relaxed) != wanted
        };
        while busy() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(20));
        }
        let updates = program.state()["updates"].clone();
        let restarts = restarts.load(Ordering::Relaxed);
        let line = json!([updates["ready"], updates["available"]["version"], restarts]);
        lines.push(line.to_string());
    };
    for _ in 0..2 {
        program.keep_current();
        note(0);
    }
    assert!(program.install());
    note(1);
    let _ = fs::remove_dir_all(&folder);
    fs::write(said, lines.join("\n")).unwrap();
}

impl Computer {
    /// Runs one of the tests above in a process of its own, and gives the lines it says.
    fn beside(&self, test: &str, named: &str, ask: bool) -> Vec<Value> {
        let said = self.root.join("said");
        let mut run = Command::new(std::env::current_exe().unwrap());
        for (name, value) in self.command(&[]).get_envs() {
            run.env(name, value.unwrap());
        }
        if ask {
            run.env("TEND_ASK", "1");
        }
        let ran = run.args(["--exact", test]).env(named, &said).output();
        let ran = ran.unwrap();
        assert!(ran.status.success(), "{ran:?}");
        let lines = fs::read_to_string(said).unwrap();
        let lines = lines.lines();
        lines
            .map(|line| serde_json::from_str(line).unwrap())
            .collect()
    }

    /// Installs both apps, offers a newer version of each and of Openware, and gives what
    /// [`a_window_that_tends_the_apps`] says.
    fn tended(&self, wave: &[u8], ask: bool) -> Vec<Value> {
        let (old, new) = (window_program("old"), window_program("new"));
        let first = [
            self.wave("0.2.0", &program()),
            self.pdf_desktop("0.1.2", &old),
        ];
        self.site.catalog(json!(first));
        assert_eq!(self.run(&["install", WAVE, PDF]).code, 0);
        let next = [self.wave("0.2.1", wave), self.pdf_desktop("0.1.3", &new)];
        self.site.catalog(json!(next));
        let own = self
            .site
            .download("openware", "0.2.0", "own.bin", &program());
        let feed = json!({"id": "openware", "version": "0.2.0", "changes": [], "downloads": [own],
            "page": format!("{}/apps/openware", self.site.url)});
        self.site
            .serve("/releases/apps/openware.json", feed.to_string());

        self.beside("a_window_that_tends_the_apps", "TEND_TEST", ask)
    }
}

#[test]
fn closed_apps_and_openware_update_by_themselves_and_an_open_app_waits() {
    let computer = Computer::new();
    let wave = [program(), b"new".to_vec()].concat();
    let turns = computer.tended(&wave, false);
    let state =
        |pdf: &str| json!({"apps": {WAVE: "0.2.1", PDF: pdf}, "own": "0.2.0", "failures": {}});
    assert_eq!(turns, [state("0.1.2"), state("0.1.3"), state("0.1.3")]);
    assert_eq!(fs::read(computer.file(WAVE)).unwrap(), wave);
    assert_eq!(fs::read(computer.file(PDF)).unwrap(), window_program("new"));
    assert_eq!(
        fs::read(computer.root.join("own-update")).unwrap(),
        program()
    );
    assert_eq!(computer.site.asked("GET /own.bin").len(), 1);
}

#[test]
fn an_update_that_fails_by_itself_says_nothing_and_leaves_the_app() {
    let computer = Computer::new();
    let turns = computer.tended(b"no program", false);
    for turn in &turns {
        assert_eq!(
            (&turn["apps"][WAVE], &turn["failures"]),
            (&json!("0.2.0"), &json!({}))
        );
    }
    assert_eq!(fs::read(computer.file(WAVE)).unwrap(), program());
    // Once for each answer of the platform.
    assert_eq!(computer.site.asked("GET /wave-0.2.1.bin").len(), 2);
}

#[test]
fn nothing_updates_by_itself_when_the_person_wants_to_be_asked() {
    let computer = Computer::new();
    let turns = computer.tended(&program(), true);
    let state = json!({"apps": {WAVE: "0.2.0", PDF: "0.1.2"}, "own": "available", "failures": {}});
    assert_eq!(turns, [state.clone(), state.clone(), state]);
    let told = |name| fs::read_to_string(computer.apps().join(PDF).join(name)).unwrap();
    assert_eq!(told("updates"), "ask");
}

#[test]
fn an_app_on_its_own_updates_for_its_next_start_and_only_once() {
    for ask in [false, true] {
        let computer = Computer::new();
        let new = window_program("new");
        let download = computer.site.download(PDF, "0.1.3", "alone.bin", &new);
        let feed = json!({"id": PDF, "version": "0.1.3", "changes": [], "downloads": [download],
            "page": format!("{}/apps/{PDF}", computer.site.url)});
        let path = format!("/releases/apps/{PDF}.json");
        computer.site.serve(&path, feed.to_string());
        let said = computer.beside("an_app_that_tends_itself", "ALONE_TEST", ask);
        let waits = if ask {
            json!([null, "0.1.3", 0])
        } else {
            json!(["0.1.3", null, 0])
        };
        assert_eq!(said, [waits.clone(), waits, json!(["0.1.3", null, 1])]);
        assert_eq!(fs::read(computer.root.join("own-update")).unwrap(), new);
        assert_eq!(computer.site.asked("GET /alone.bin").len(), 1);
    }
}
