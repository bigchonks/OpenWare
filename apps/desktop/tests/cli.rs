//! The Suite app's command line against a platform on this computer: the real program, the real
//! requests and real files, with downloads signed by a key of the test's own.

#![cfg(test)]

use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};

use ed25519_dalek::{Signer, SigningKey};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

const SUITE: &str = env!("CARGO_BIN_EXE_suite-desktop");
const OS: &str = std::env::consts::OS;
const ARCH: &str = std::env::consts::ARCH;
const WAVE: &str = "wave-editor";

fn key() -> SigningKey {
    SigningKey::from_bytes(&[7u8; 32])
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// A platform on this computer that answers each path with the body given for it.
struct Site {
    url: String,
    files: Arc<Mutex<HashMap<String, Vec<u8>>>>,
}

impl Site {
    fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
        let files: Arc<Mutex<HashMap<String, Vec<u8>>>> = Arc::default();
        let served = files.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let mut request = Vec::new();
                let mut byte = [0u8; 1];
                while !request.ends_with(b"\r\n\r\n") && stream.read(&mut byte).unwrap_or(0) == 1 {
                    request.push(byte[0]);
                }
                let line = String::from_utf8_lossy(&request);
                let path = line.split(' ').nth(1).unwrap_or_default().to_owned();
                let body = served.lock().unwrap().get(&path).cloned();
                let (status, body) = match body {
                    Some(body) => ("200 OK", body),
                    None => ("404 Not Found", b"{}".to_vec()),
                };
                let head = format!(
                    "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                let _ = stream.write_all(head.as_bytes());
                let _ = stream.write_all(&body);
            }
        });
        Self { url, files }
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
        let message = format!("suite-update-v1\n{id}\n{version}\n{OS}\n{ARCH}\n{sha256}\n");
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
        let name = format!("suite-desktop-cli-{}-{number}", std::process::id());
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

    fn run(&self, args: &[&str]) -> Ran {
        let output = Command::new(SUITE)
            .args(args)
            .env("SUITE_UPDATE_TEST", self.root.join("settings.json"))
            .env("SUITE_AGENT_HOME", self.root.join("state"))
            .env("SUITE_APPS_HOME", self.apps())
            .env("SUITE_MENU_HOME", self.menu())
            .env("SUITE_LANGUAGE", "en")
            .env("STAND_IN_VERSION", &*self.says.lock().unwrap())
            .output()
            .unwrap();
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
            "downloads": [self.site.download(WAVE, version, &file, bytes)]})
    }

    fn pdf(&self) -> Value {
        json!({"id": "pdf-toolkit", "name": "PDF toolkit", "description": "Works on PDF files.",
            "project": "pdf-toolkit", "version": "0.1.3",
            "page": format!("{}/apps/pdf-toolkit", self.site.url),
            "open": format!("{}/t/pdf-toolkit", self.site.url), "changes": [], "downloads": []})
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
        "downloads": [{"os": "plan9", "arch": ARCH, "url": "https://suite.example/plan", "size": 9,
            "sha256": "0".repeat(64)}]});
    let wave = computer.wave("0.2.1", b"\x7fELF wave");
    computer
        .site
        .catalog(json!([wave, computer.pdf(), elsewhere, escape]));

    let listed = computer.run(&["list", "--json"]);
    assert_eq!(listed.code, 0, "{}", listed.errors);
    let document = listed.json();
    assert_eq!(document["channel"], "stable");
    let apps = document["apps"].as_array().unwrap();
    let ids: Vec<_> = apps.iter().map(|app| app["id"].as_str().unwrap()).collect();
    assert_eq!(ids, [WAVE, "pdf-toolkit", "plan-editor"]);
    assert_eq!(
        apps[0],
        json!({"id": WAVE, "name": "Wave editor", "kind": "desktop",
        "state": "available", "installed": null, "version": "0.2.1", "size": 9, "file": null})
    );
    assert_eq!(
        (&apps[1]["kind"], &apps[1]["state"]),
        (&json!("browser"), &json!("browser"))
    );
    assert_eq!(apps[2]["state"], "elsewhere");

    let text = computer.run(&["list"]);
    assert_eq!(text.code, 0);
    let lines: Vec<_> = text.out.lines().collect();
    assert_eq!(lines.len(), 3, "{}", text.out);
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
    assert_eq!(fs::read_dir(file.parent().unwrap()).unwrap().count(), 1);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(
            fs::metadata(&file).unwrap().permissions().mode() & 0o111,
            0o111
        );
        let entry = fs::read_to_string(computer.menu().join("suite-wave-editor.desktop")).unwrap();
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
fn the_command_line_names_its_modes_and_refuses_what_makes_no_sense() {
    let computer = Computer::new();
    let version = computer.run(&["version"]);
    assert_eq!((version.code, version.out.trim()), (0, "0.1.0"));
    let help = computer.run(&["--help"]);
    assert!(help.out.contains("suite uninstall APP..."), "{}", help.out);
    let wrong = computer.run(&["install"]);
    assert_eq!(wrong.code, 2);
    assert!(
        wrong.errors.contains("Name the app to install."),
        "{}",
        wrong.errors
    );
    assert!(wrong.out.is_empty());
}
