use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use ed25519_dalek::{Signer, SigningKey};
use flate2::Compression;
use flate2::write::GzEncoder;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use super::feed::{Download, compare};
use super::verify::signed_message;
use super::{Channel, Check, Listed, Progress, Update, UpdateError, Updater, fetch, install};
use crate::settings::Settings;

const TOOL: &str = "desk-editor";
const FEED: &str = "/releases/apps/desk-editor.json";
const OS: &str = std::env::consts::OS;
const ARCH: &str = std::env::consts::ARCH;

fn key() -> SigningKey {
    SigningKey::from_bytes(&[7u8; 32])
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn sha256(bytes: &[u8]) -> String {
    hex(&Sha256::digest(bytes))
}

/// A site on this computer that answers each path with the body given for it.
struct Site {
    url: String,
    files: Arc<Mutex<HashMap<String, Vec<u8>>>>,
    hits: Arc<Mutex<Vec<String>>>,
}

impl Site {
    fn start() -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
        let files: Arc<Mutex<HashMap<String, Vec<u8>>>> = Arc::default();
        let hits: Arc<Mutex<Vec<String>>> = Arc::default();
        let (served, seen) = (files.clone(), hits.clone());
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
                seen.lock().unwrap().push(path.clone());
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
        Self { url, files, hits }
    }

    fn serve(&self, path: &str, body: impl Into<Vec<u8>>) {
        self.files
            .lock()
            .unwrap()
            .insert(path.to_owned(), body.into());
    }

    fn feed(&self, feed: &Value) {
        self.serve(FEED, feed.to_string());
    }

    fn asked(&self, path: &str) -> bool {
        self.hits.lock().unwrap().iter().any(|hit| hit == path)
    }

    /// A download entry for `file`, which the site serves as `bytes`, signed for `version`.
    fn download(&self, version: &str, file: &str, bytes: &[u8]) -> Value {
        self.download_of(TOOL, version, file, bytes)
    }

    /// As `download`, signed for the app `tool`.
    fn download_of(&self, tool: &str, version: &str, file: &str, bytes: &[u8]) -> Value {
        self.serve(&format!("/{file}"), bytes);
        let mut entry = Download {
            os: OS.to_owned(),
            arch: ARCH.to_owned(),
            url: format!("{}/{file}", self.url),
            size: bytes.len() as u64,
            sha256: sha256(bytes),
            signature: None,
        };
        let message = signed_message(tool, version, &entry);
        entry.signature = Some(hex(&key().sign(message.as_bytes()).to_bytes()));
        json!({"os": entry.os, "arch": entry.arch, "url": entry.url, "size": entry.size,
            "sha256": entry.sha256, "signature": entry.signature})
    }
}

/// An updater on version 0.1.5 that trusts the test key and installs to a file of its own, in a
/// folder that goes when the test ends.
struct Fixture {
    site: Site,
    folder: PathBuf,
    target: PathBuf,
    updater: Updater,
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.folder);
    }
}

fn fixture(name: &str) -> Fixture {
    let site = Site::start();
    let folder =
        std::env::temp_dir().join(format!("openware-native-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&folder);
    fs::create_dir_all(&folder).unwrap();
    let target = folder.join("app");
    fs::write(&target, b"old version").unwrap();
    let settings = Settings {
        version: "0.1.5".to_owned(),
        stable: Some(site.url.clone()),
        preview: None,
        public_key: Some(hex(key().verifying_key().as_bytes())),
        target: Some(target.clone()),
    };
    let updater = Updater::with_settings(TOOL, settings);
    Fixture {
        site,
        folder,
        target,
        updater,
    }
}

impl Fixture {
    fn offer(&self, downloads: Vec<Value>) -> Update {
        self.site.feed(&json!({"id": TOOL, "version": "0.1.7", "page": format!("{}/apps/{TOOL}", self.site.url), "downloads": downloads}));
        match self.updater.check(Channel::Stable).unwrap() {
            Check::Available(update) => update,
            Check::Current { .. } => panic!("an update was expected"),
        }
    }

    fn install(&self, update: &Update) -> Result<Vec<Progress>, UpdateError> {
        let mut seen = Vec::new();
        self.updater
            .install(update, &mut |progress| seen.push(progress))?;
        Ok(seen)
    }

    fn untouched(&self) -> bool {
        let leftovers = fs::read_dir(&self.folder).unwrap().count();
        fs::read(&self.target).unwrap() == b"old version" && leftovers == 1
    }

    /// The path of a scratch file an install by the process `id` makes beside the binary.
    fn scratch(&self, purpose: &str, id: u32) -> PathBuf {
        self.folder.join(format!("app.{purpose}-{id}"))
    }
}

/// A `.tar.gz` holding one file with these bytes, as the Linux download is.
fn archive(bytes: &[u8]) -> Vec<u8> {
    let mut archive = tar::Builder::new(GzEncoder::new(Vec::new(), Compression::default()));
    let mut header = tar::Header::new_gnu();
    header.set_size(bytes.len() as u64);
    header.set_mode(0o644);
    header.set_cksum();
    archive
        .append_data(&mut header, "desk-editor", bytes)
        .unwrap();
    archive.into_inner().unwrap().finish().unwrap()
}

fn set(field: &str, value: Value, mut entry: Value) -> Value {
    entry[field] = value;
    entry
}

#[test]
fn versions_compare_by_their_numbers() {
    use std::cmp::Ordering::{Equal, Greater, Less};
    assert_eq!(compare("0.1.10", "0.1.9"), Greater);
    assert_eq!(compare("0.2.0", "0.10.0"), Less);
    assert_eq!(compare("1.0", "1.0.0"), Equal);
    assert_eq!(compare("0.1.5-dev", "0.1.5"), Equal);
    assert_eq!(compare("0.0.1", "0.0.0-dev"), Greater);
    assert_eq!(compare("dev", "0.0.1"), Less);
}

#[test]
fn channels_parse_from_their_names() {
    assert_eq!("stable".parse(), Ok(Channel::Stable));
    assert_eq!("preview".parse(), Ok(Channel::Preview));
    assert_eq!(Channel::Preview.as_str(), "preview");
    assert_eq!(Channel::default(), Channel::Stable);
    assert!("beta".parse::<Channel>().is_err());
}

#[test]
fn plain_http_is_for_this_computer_only() {
    assert!(fetch::allowed("https://openware.example/apps/x"));
    assert!(fetch::allowed("http://127.0.0.1:4173/x"));
    assert!(fetch::allowed("http://app.localhost:4173"));
    assert!(fetch::allowed("http://[::1]:8080/x"));
    assert!(!fetch::allowed("http://openware.example/x"));
    assert!(!fetch::allowed("http://localhost@openware.example/x"));
    assert!(!fetch::allowed("http://localhost.openware.example/x"));
    assert!(!fetch::allowed("file:///etc/passwd"));
    assert!(!fetch::allowed("https://"));
}

#[test]
fn a_site_over_plain_http_elsewhere_is_refused() {
    let settings = Settings {
        version: "0.1.5".to_owned(),
        stable: Some("http://openware.example".to_owned()),
        ..Settings::default()
    };
    let outcome = Updater::with_settings(TOOL, settings).check(Channel::Stable);
    assert!(
        matches!(outcome, Err(UpdateError::Network(_))),
        "{outcome:?}"
    );
}

#[test]
fn a_channel_s_site_is_given_without_its_last_slash_and_only_when_it_may_be_talked_to() {
    let settings = Settings {
        stable: Some("https://openware.example/".to_owned()),
        preview: Some("http://staging.openware.example".to_owned()),
        target: Some(std::env::temp_dir().join("opens-no-browser")),
        ..Settings::default()
    };
    let updater = Updater::with_settings(TOOL, settings);
    assert_eq!(
        updater.shell(Channel::Stable),
        Some("https://openware.example")
    );
    assert_eq!(updater.shell(Channel::Preview), None);
    assert_eq!(updater.open_site_page(Channel::Stable, "/account"), Ok(()));
    assert_eq!(
        updater.open_site_page(Channel::Preview, "/account"),
        Err(UpdateError::Unsupported)
    );
}

#[test]
fn a_build_without_sites_is_unsupported() {
    let updater = Updater::with_settings(TOOL, Settings::default());
    assert!(!updater.supported());
    assert_eq!(
        updater.check(Channel::Stable).err(),
        Some(UpdateError::Unsupported)
    );
}

#[test]
fn an_updater_can_run_a_version_it_was_not_compiled_with() {
    let updater = Updater::with_version("pdf-toolkit", "0.3.9");
    assert_eq!(updater.current_version(), "0.3.9");
    assert_eq!(
        Updater::new("pdf-toolkit").current_version(),
        crate::version()
    );
}

#[test]
fn the_same_or_an_older_version_is_current() {
    let f = fixture("current");
    assert!(f.updater.supported());
    for version in [json!("0.1.5"), json!("0.1.4"), Value::Null] {
        f.site.feed(&json!({"id": TOOL, "version": version}));
        let found = f.updater.check(Channel::Stable).unwrap();
        assert!(
            matches!(found, Check::Current { ref version } if version == "0.1.5"),
            "{found:?}"
        );
    }
    assert_eq!(
        f.updater.check(Channel::Preview).err(),
        Some(UpdateError::Unsupported)
    );
}

#[test]
fn a_newer_version_lists_what_changed_since_the_running_one() {
    let f = fixture("available");
    let change = |version: &str, added: &str| json!({"version": version, "date": "2026-11-14T18:35:20+00:00", "added": [added], "fixed": [], "extra": 1});
    f.site.feed(&json!({
        "id": TOOL, "name": "Desk editor", "version": "0.1.7", "page": "https://openware.example/apps/desk-editor",
        "changes": [change("0.1.5", "five"), change("0.1.6", "six"), change("0.1.7", "seven"), change("0.1.4", "four"), change("0.1.8", "eight")],
        "downloads": [f.site.download("0.1.7", "app.bin", b"new version")],
    }));
    let Check::Available(update) = f.updater.check(Channel::Stable).unwrap() else {
        panic!("an update was expected");
    };
    assert_eq!(update.version, "0.1.7");
    assert_eq!(update.page, "https://openware.example/apps/desk-editor");
    assert_eq!(update.size, 11);
    assert!(update.installable());
    let listed: Vec<_> = update
        .changes
        .iter()
        .map(|c| (c.version.as_str(), c.added[0].as_str()))
        .collect();
    assert_eq!(listed, [("0.1.7", "seven"), ("0.1.6", "six")]);
    assert_eq!(update.changes[0].date, "2026-11-14T18:35:20+00:00");
}

#[test]
fn a_feed_that_is_missing_or_wrong_is_a_problem() {
    let f = fixture("feed");
    assert!(matches!(
        f.updater.check(Channel::Stable),
        Err(UpdateError::Feed(_))
    ));
    let nowhere = Settings {
        stable: Some("http://127.0.0.1:9".to_owned()),
        ..Settings::default()
    };
    let unreachable = Updater::with_settings(TOOL, nowhere).check(Channel::Stable);
    assert!(
        matches!(unreachable, Err(UpdateError::Network(_))),
        "{unreachable:?}"
    );
    f.site.serve(FEED, "not json");
    assert!(matches!(
        f.updater.check(Channel::Stable),
        Err(UpdateError::Feed(_))
    ));
    f.site
        .feed(&json!({"id": "another-app", "version": "9.0.0"}));
    assert!(matches!(
        f.updater.check(Channel::Stable),
        Err(UpdateError::Feed(_))
    ));
    f.site.feed(&json!({"id": TOOL, "version": "newest"}));
    assert!(matches!(
        f.updater.check(Channel::Stable),
        Err(UpdateError::Feed(_))
    ));
}

#[test]
fn an_update_without_a_signed_download_for_this_system_is_not_installable() {
    let f = fixture("unsigned");
    let mut unsigned = f.site.download("0.1.7", "app.bin", b"new version");
    unsigned.as_object_mut().unwrap().remove("signature");
    let update = f.offer(vec![unsigned]);
    assert!(!update.installable());
    assert_eq!(f.install(&update).err(), Some(UpdateError::Signature));

    let other = set(
        "os",
        json!("other-system"),
        f.site.download("0.1.7", "app.bin", b"new version"),
    );
    let update = f.offer(vec![other]);
    assert!(!update.installable());
    assert_eq!(update.size, 0);
    assert!(matches!(f.install(&update), Err(UpdateError::Feed(_))));
    assert!(f.untouched());
    assert_eq!(f.updater.open_page(&update), Ok(()));
}

#[test]
fn a_bad_signature_is_refused_before_anything_is_downloaded() {
    let f = fixture("signature");
    let signed_for_another_version = f.site.download("0.1.6", "app.bin", b"new version");
    let update = f.offer(vec![signed_for_another_version]);
    assert!(update.installable());
    assert_eq!(f.install(&update).err(), Some(UpdateError::Signature));

    let forged = set(
        "signature",
        json!("ab".repeat(64)),
        f.site.download("0.1.7", "app.bin", b"new version"),
    );
    assert_eq!(
        f.install(&f.offer(vec![forged])).err(),
        Some(UpdateError::Signature)
    );
    assert!(!f.site.asked("/app.bin"));
    assert!(f.untouched());
}

#[test]
fn a_file_that_is_not_the_signed_one_is_refused() {
    let f = fixture("tampered");
    let entry = f.site.download("0.1.7", "app.bin", b"new version");
    f.site.serve("/app.bin", "bad version");
    assert_eq!(
        f.install(&f.offer(vec![entry])).err(),
        Some(UpdateError::Checksum)
    );
    assert!(f.site.asked("/app.bin"));
    assert!(f.untouched());

    let gone = f.site.download("0.1.7", "gone.bin", b"new version");
    f.site.files.lock().unwrap().remove("/gone.bin");
    assert!(matches!(
        f.install(&f.offer(vec![gone])),
        Err(UpdateError::Feed(_))
    ));
    assert!(f.untouched());
}

#[test]
fn a_download_larger_than_signed_is_refused() {
    let f = fixture("oversize");
    let entry = f.site.download("0.1.7", "app.bin", b"new version");
    f.site.serve("/app.bin", vec![b'x'; 300_000]);
    assert_eq!(
        f.install(&f.offer(vec![entry])).err(),
        Some(UpdateError::Checksum)
    );
    assert!(f.untouched());
}

#[test]
fn a_verified_file_replaces_the_binary() {
    let f = fixture("raw");
    let update = f.offer(vec![f.site.download("0.1.7", "app.bin", b"new version")]);
    let progress = f.install(&update).unwrap();
    assert_eq!(
        progress.last(),
        Some(&Progress {
            received: 11,
            total: 11
        })
    );
    assert_eq!(fs::read(&f.target).unwrap(), b"new version");
    assert_eq!(fs::read_dir(f.target.parent().unwrap()).unwrap().count(), 1);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(
            fs::metadata(&f.target).unwrap().permissions().mode() & 0o777,
            0o755
        );
    }
    assert_eq!(f.updater.restart(), Ok(()));
}

#[test]
fn a_verified_archive_is_unpacked_into_the_binary() {
    let f = fixture("archive");
    let packed = archive(b"new version");
    let update = f.offer(vec![f.site.download("0.1.7", "app.tar.gz", &packed)]);
    assert_eq!(update.size, packed.len() as u64);
    f.install(&update).unwrap();
    assert_eq!(fs::read(&f.target).unwrap(), b"new version");
    assert_eq!(fs::read_dir(f.target.parent().unwrap()).unwrap().count(), 1);

    let empty = tar::Builder::new(GzEncoder::new(Vec::new(), Compression::default()));
    let packed = empty.into_inner().unwrap().finish().unwrap();
    let update = f.offer(vec![f.site.download("0.1.7", "empty.tar.gz", &packed)]);
    assert!(matches!(f.install(&update), Err(UpdateError::Install(_))));
    assert_eq!(fs::read(&f.target).unwrap(), b"new version");
}

#[test]
fn an_archive_is_known_by_its_bytes_whatever_its_address() {
    let f = fixture("renamed");
    let packed = archive(b"new version");
    for file in ["app.bin", "app.tar.gz?as=program"] {
        fs::write(&f.target, b"old version").unwrap();
        let update = f.offer(vec![f.site.download("0.1.7", file, &packed)]);
        f.install(&update).unwrap();
        assert_eq!(fs::read(&f.target).unwrap(), b"new version", "{file}");
    }

    let short = f.offer(vec![f.site.download("0.1.7", "short.tar.gz", b"\x1f")]);
    f.install(&short).unwrap();
    assert_eq!(fs::read(&f.target).unwrap(), b"\x1f");
    assert_eq!(fs::read_dir(&f.folder).unwrap().count(), 1);
}

#[test]
fn only_a_program_for_the_system_replaces_the_running_one() {
    assert!(install::is_program(b"\x7fELF\x02\x01", "linux"));
    assert!(install::is_program(b"MZ\x90\x00", "windows"));
    for not_a_program in [&b"\x1f\x8b\x08\x00"[..], b"MZ\x90\x00", b"\x7fEL", b""] {
        assert!(!install::is_program(not_a_program, "linux"));
    }
    for not_a_program in [&b"\x1f\x8b\x08\x00"[..], b"\x7fELF", b"M", b""] {
        assert!(!install::is_program(not_a_program, "windows"));
    }
    assert!(install::is_program(b"\xcf\xfa\xed\xfe", "macos"));
}

#[test]
fn what_an_interrupted_install_left_behind_is_removed() {
    let f = fixture("leftovers");
    let another = std::process::id().wrapping_add(1);
    let stale = [f.scratch("download", another), f.scratch("update", another)];
    for file in &stale {
        fs::write(file, b"half a download").unwrap();
    }
    let kept = [
        f.folder.join("app.download-notes"),
        f.folder.join("app.update-"),
        f.folder.join("other.download-1"),
    ];
    for file in &kept {
        fs::write(file, b"not a scratch file").unwrap();
    }
    let update = f.offer(vec![f.site.download("0.1.7", "app.bin", b"new version")]);
    f.install(&update).unwrap();
    assert_eq!(fs::read(&f.target).unwrap(), b"new version");
    assert!(stale.iter().all(|file| !file.exists()));
    assert!(kept.iter().all(|file| file.exists()));
}

#[cfg(unix)]
#[test]
fn a_link_in_a_scratch_file_s_place_is_not_written_through() {
    let f = fixture("link");
    let elsewhere = fixture("link-target");
    let packed = archive(b"new version");
    for purpose in ["download", "update"] {
        std::os::unix::fs::symlink(&elsewhere.target, f.scratch(purpose, std::process::id()))
            .unwrap();
    }
    let update = f.offer(vec![f.site.download("0.1.7", "app.tar.gz", &packed)]);
    f.install(&update).unwrap();
    assert_eq!(fs::read(&f.target).unwrap(), b"new version");
    assert!(elsewhere.untouched());
}

/// The second folder is one the app may not remove the link from, as a shared folder is when
/// another user put the link there. An administrator removes it all the same.
#[cfg(unix)]
#[test]
fn a_scratch_file_is_made_anew_and_never_through_a_link() {
    use std::os::unix::fs::PermissionsExt;
    let f = fixture("scratch");
    let elsewhere = fixture("scratch-target");
    let place = f.scratch("download", std::process::id());
    for folder_mode in [0o755, 0o555] {
        std::os::unix::fs::symlink(&elsewhere.target, &place).unwrap();
        fs::set_permissions(&f.folder, fs::Permissions::from_mode(folder_mode)).unwrap();
        let scratch = install::Scratch::beside(&f.target, "download");
        let written = scratch
            .create()
            .and_then(|mut file| file.write_all(b"a download"));
        fs::set_permissions(&f.folder, fs::Permissions::from_mode(0o755)).unwrap();
        let removable = folder_mode == 0o755;
        assert!(written.is_ok() || !removable, "{written:?}");
        let made_anew = fs::symlink_metadata(&place).unwrap().is_file();
        assert_eq!(made_anew, written.is_ok());
        assert!(elsewhere.untouched(), "{folder_mode:o}");
    }
}

#[test]
fn a_feed_read_over_https_names_only_https_addresses() {
    assert!(fetch::allowed_from(true, "http://127.0.0.1:4173/x"));
    assert!(fetch::allowed_from(true, "https://openware.example/x"));
    assert!(fetch::allowed_from(false, "https://openware.example/x"));
    assert!(!fetch::allowed_from(false, "http://127.0.0.1:4173/x"));
    assert!(!fetch::allowed_from(true, "http://openware.example/x"));
    assert!(fetch::is_local("http://127.0.0.1:4173"));
    assert!(!fetch::is_local("https://openware.example"));

    let f = fixture("https-site");
    let mut update = f.offer(vec![f.site.download("0.1.7", "app.bin", b"new version")]);
    assert_eq!(f.updater.open_page(&update), Ok(()));
    update.local_site = false;
    let outcome = f.install(&update);
    assert!(
        matches!(outcome, Err(UpdateError::Network(_))),
        "{outcome:?}"
    );
    assert!(!f.site.asked("/app.bin"));
    assert!(f.untouched());
    assert!(matches!(
        f.updater.open_page(&update),
        Err(UpdateError::Feed(_))
    ));
}

#[test]
fn every_updater_has_the_path_the_process_first_found_its_binary_at() {
    let noted = install::running_binary().unwrap();
    assert_eq!(noted, std::env::current_exe().unwrap());
    for _ in 0..2 {
        let updater = Updater::with_settings(TOOL, Settings::default());
        assert!(updater.exe.is_some_and(|exe| std::ptr::eq(exe, noted)));
    }
}

const CATALOG: &str = "/releases/apps.json";
const OTHER: &str = "wave-editor";

/// Bytes the system this test runs on takes for a program.
fn program(rest: &[u8]) -> Vec<u8> {
    let start: &[u8] = if OS == "windows" { b"MZ" } else { b"\x7fELF" };
    [start, rest].concat()
}

impl Fixture {
    /// The apps the site's catalog lists, after it is given `apps`.
    fn listed(&self, apps: Value) -> Vec<Listed> {
        self.site.serve(
            CATALOG,
            json!({"environment": "production", "apps": apps}).to_string(),
        );
        self.updater.catalog(Channel::Stable).unwrap()
    }

    /// The catalog's entry for the other app at `version`, with a signed download of `bytes`.
    fn other(&self, version: &str, bytes: &[u8]) -> Listed {
        let download = self.site.download_of(OTHER, version, "wave.bin", bytes);
        let apps = json!([{"id": OTHER, "name": "Wave editor", "version": version,
            "page": format!("{}/apps/{OTHER}", self.site.url), "downloads": [download]}]);
        self.listed(apps).remove(0)
    }

    /// An updater that keeps the other app in this fixture's folder, at `installed`.
    fn keeper(&self, installed: Option<&str>) -> (Updater, PathBuf) {
        let place = self.folder.join("apps").join(OTHER).join("wave");
        let settings = Settings {
            target: None,
            ..self.updater.settings.clone()
        };
        let keeper = Updater::with_settings(OTHER, settings).keeping(&place, installed);
        (keeper, place)
    }
}

#[test]
fn the_catalog_lists_every_app_but_the_one_that_asks() {
    let f = fixture("catalog");
    let desktop = f
        .site
        .download_of(OTHER, "0.2.1", "wave.bin", b"desktop app");
    let elsewhere = json!({"os": "plan9", "arch": ARCH, "url": "https://openware.example/x",
        "size": 5, "sha256": "0".repeat(64)});
    let apps = f.listed(json!([
        {"id": TOOL, "name": "Desk editor", "version": "9.9.9"},
        {"id": OTHER, "name": "Wave editor", "description": "Edits sound.", "project": "audio",
            "version": "0.2.1", "page": "https://openware.example/apps/wave-editor",
            "changes": [{"version": "0.2.1", "date": "", "added": ["Fades"], "fixed": []}],
            "downloads": [desktop, elsewhere]},
        {"id": "pdf-toolkit", "name": "PDF toolkit", "project": "pdf-toolkit", "version": "0.1.3",
            "page": "https://openware.example/apps/pdf-toolkit", "open": "https://openware.example/t/pdf-toolkit",
            "downloads": []},
        {"id": "broken", "version": "newest"},
        {"name": "No id"},
    ]));
    let ids: Vec<_> = apps.iter().map(|app| app.id.as_str()).collect();
    assert_eq!(ids, [OTHER, "pdf-toolkit"]);
    let wave = &apps[0];
    assert!(wave.desktop() && wave.for_this_system());
    assert_eq!(
        (wave.name.as_str(), wave.project.as_str()),
        ("Wave editor", "audio")
    );
    assert_eq!(wave.description, "Edits sound.");
    assert_eq!(wave.version.as_deref(), Some("0.2.1"));
    assert_eq!(wave.systems, [OS, "plan9"]);
    assert_eq!(wave.size, 11);
    assert_eq!(wave.changes[0].added, ["Fades"]);
    assert_eq!(wave.open, None);
    let pdf = &apps[1];
    assert!(!pdf.desktop() && !pdf.for_this_system());
    assert_eq!(
        pdf.open.as_deref(),
        Some("https://openware.example/t/pdf-toolkit")
    );
    assert!(f.site.asked(CATALOG));
}

#[test]
fn a_catalog_kept_as_the_site_sent_it_reads_as_the_same_apps() {
    let f = fixture("kept-catalog");
    let desktop = f
        .site
        .download_of(OTHER, "0.2.1", "wave.bin", b"desktop app");
    let apps = json!([
        {"id": TOOL, "name": "Desk editor", "version": "9.9.9"},
        {"id": OTHER, "name": "Wave editor", "version": "0.2.1", "downloads": [desktop]},
    ]);
    f.site.serve(CATALOG, json!({"apps": apps}).to_string());
    let body = f.updater.fetch_catalog(Channel::Stable).unwrap();
    let read = f.updater.read_catalog(Channel::Stable, &body).unwrap();
    let ids: Vec<_> = read.iter().map(|app| app.id.as_str()).collect();
    assert_eq!(ids, [OTHER]);
    let (keeper, _) = f.keeper(None);
    assert!(matches!(keeper.offer(&read[0]), Check::Available(update) if update.installable()));
    assert!(matches!(
        f.updater.read_catalog(Channel::Stable, "not json"),
        Err(UpdateError::Feed(_))
    ));
    assert_eq!(
        f.updater.read_catalog(Channel::Preview, &body).err(),
        Some(UpdateError::Unsupported)
    );
}

#[test]
fn a_catalog_that_is_missing_or_wrong_is_a_problem() {
    let f = fixture("no-catalog");
    for body in [None, Some("not json"), Some(r#"{"apps": {}}"#), Some("[]")] {
        if let Some(body) = body {
            f.site.serve(CATALOG, body);
        }
        let outcome = f.updater.catalog(Channel::Stable);
        assert!(
            matches!(outcome, Err(UpdateError::Feed(_))),
            "{body:?}: {outcome:?}"
        );
    }
    assert_eq!(
        f.updater.catalog(Channel::Preview).err(),
        Some(UpdateError::Unsupported)
    );
}

#[test]
fn an_app_that_is_not_kept_yet_is_installed_to_its_place() {
    let f = fixture("keep");
    let bytes = program(b" wave 0.0.0");
    let listed = f.other("0.0.0", &bytes);
    let (keeper, place) = f.keeper(None);
    assert_eq!(keeper.current_version(), "");
    let Check::Available(update) = keeper.offer(&listed) else {
        panic!("a version was expected");
    };
    assert!(update.installable());
    assert_eq!(update.version, "0.0.0");
    let mut seen = Vec::new();
    keeper
        .install(&update, &mut |progress| seen.push(progress))
        .unwrap();
    assert_eq!(fs::read(&place).unwrap(), bytes);
    assert_eq!(
        seen.last().map(|p| (p.received, p.total)),
        Some((bytes.len() as u64, bytes.len() as u64))
    );
    assert_eq!(fs::read_dir(place.parent().unwrap()).unwrap().count(), 1);
    assert_eq!(fs::read(&f.target).unwrap(), b"old version");
    assert!(matches!(keeper.restart(), Err(UpdateError::Install(_))));
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(
            fs::metadata(&place).unwrap().permissions().mode() & 0o111,
            0o111
        );
    }
}

#[test]
fn a_kept_app_is_offered_only_a_newer_version_and_is_replaced_by_it() {
    let f = fixture("keep-newer");
    let bytes = program(b" wave 0.2.1");
    let listed = f.other("0.2.1", &bytes);
    for same_or_newer in ["0.2.1", "0.3.0"] {
        let (keeper, _) = f.keeper(Some(same_or_newer));
        let found = keeper.offer(&listed);
        assert!(
            matches!(found, Check::Current { ref version } if version == same_or_newer),
            "{found:?}"
        );
    }
    let (keeper, place) = f.keeper(Some("0.2.0"));
    fs::create_dir_all(place.parent().unwrap()).unwrap();
    fs::write(&place, b"wave 0.2.0").unwrap();
    let Check::Available(update) = keeper.offer(&listed) else {
        panic!("an update was expected");
    };
    keeper.install(&update, &mut |_| {}).unwrap();
    assert_eq!(fs::read(&place).unwrap(), bytes);
}

#[test]
fn a_kept_app_stays_as_it_was_when_the_download_is_not_a_program_or_not_signed_for_it() {
    let f = fixture("keep-refused");
    let (keeper, place) = f.keeper(Some("0.2.0"));
    fs::create_dir_all(place.parent().unwrap()).unwrap();
    fs::write(&place, b"wave 0.2.0").unwrap();
    let listed = f.other("0.2.1", b"just text");
    let Check::Available(update) = keeper.offer(&listed) else {
        panic!("an update was expected");
    };
    let refused = keeper.install(&update, &mut |_| {});
    assert!(
        matches!(refused, Err(UpdateError::Install(_))),
        "{refused:?}"
    );

    // Signed for the app that asks, not for the one that is kept.
    let wrong = f.site.download("0.2.1", "wave.bin", &program(b" wave"));
    let apps = json!([{"id": OTHER, "version": "0.2.1", "downloads": [wrong]}]);
    let listed = f.listed(apps).remove(0);
    let Check::Available(update) = keeper.offer(&listed) else {
        panic!("an update was expected");
    };
    assert_eq!(
        keeper.install(&update, &mut |_| {}).err(),
        Some(UpdateError::Signature)
    );
    assert_eq!(fs::read(&place).unwrap(), b"wave 0.2.0");
    assert_eq!(fs::read_dir(place.parent().unwrap()).unwrap().count(), 1);
}

#[test]
fn a_listed_app_opens_only_at_addresses_its_catalog_may_name() {
    let f = fixture("browse");
    let local = format!("{}/t/pdf-toolkit", f.site.url);
    let apps = f.listed(json!([
        {"id": "pdf-toolkit", "page": format!("{}/apps/pdf-toolkit", f.site.url), "open": local},
        {"id": OTHER, "page": "file:///etc/passwd"},
    ]));
    assert_eq!(f.updater.open_in_browser(&apps[0]), Ok(()));
    assert_eq!(f.updater.open_listed_page(&apps[0]), Ok(()));
    assert!(matches!(
        f.updater.open_in_browser(&apps[1]),
        Err(UpdateError::Feed(_))
    ));
    assert!(matches!(
        f.updater.open_listed_page(&apps[1]),
        Err(UpdateError::Feed(_))
    ));
}
