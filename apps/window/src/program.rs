//! What the page may ask of the program itself: which app and version it is, which channel it
//! follows, and its updates. A desktop app made from a native tool has an About dialog, a check
//! for updates and a channel setting; the shell draws the same for a window from what is here.

use std::io;
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use openware_native::updates::{Channel, Check, Progress, Update, Updater};
use serde_json::{Value, json};
use wry::http::{Method, Request};

use crate::bundle::App;
use crate::serve::Served;

const CHANNEL_FILE: &str = "channel";
const UPDATES_FILE: &str = "updates";
const AUTOMATIC: &str = "automatic";
const ASK: &str = "ask";
/// Progress is told to the page at most this often.
const TOLD_EVERY: Duration = Duration::from_millis(200);

/// The channel the app in `folder` follows: the one kept there, else Stable.
pub fn kept_channel(folder: &Path) -> Channel {
    let kept = std::fs::read_to_string(folder.join(CHANNEL_FILE)).ok();
    kept.and_then(|text| Channel::from_str(text.trim()).ok())
        .unwrap_or_default()
}

pub fn keep_channel(folder: &Path, channel: Channel) -> io::Result<()> {
    std::fs::create_dir_all(folder)?;
    std::fs::write(folder.join(CHANNEL_FILE), channel.as_str())
}

/// Whether the app in `folder` installs updates by itself, as it does unless the person said not to.
pub fn kept_automatic(folder: &Path) -> bool {
    let kept = std::fs::read_to_string(folder.join(UPDATES_FILE)).ok();
    kept.is_none_or(|text| text.trim() != ASK)
}

pub fn keep_automatic(folder: &Path, automatic: bool) -> io::Result<()> {
    std::fs::create_dir_all(folder)?;
    std::fs::write(folder.join(UPDATES_FILE), updates_word(automatic))
}

/// How the command line and the file name the choice.
pub const fn updates_word(automatic: bool) -> &'static str {
    if automatic { AUTOMATIC } else { ASK }
}

pub fn updates_named(word: &str) -> Option<bool> {
    match word {
        AUTOMATIC => Some(true),
        ASK => Some(false),
        _ => None,
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Phase {
    Idle,
    Checking,
    Installing,
}

impl Phase {
    const fn name(self) -> &'static str {
        match self {
            Self::Idle => "idle",
            Self::Checking => "checking",
            Self::Installing => "installing",
        }
    }
}

#[derive(Debug)]
struct Shared {
    channel: Channel,
    automatic: bool,
    phase: Phase,
    checked: bool,
    available: Option<Update>,
    /// The version that was installed while the app was open. It runs from the next start on, and
    /// until then nothing more is installed.
    ready: Option<String>,
    progress: Option<Progress>,
    problem: Option<String>,
}

/// What the page asks under `/window/`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Asked {
    State,
    Check,
    Install,
    Automatic(bool),
    Follow(Channel),
}

/// Reads a request to the program. `path` is what follows `/window/`.
pub fn asked(path: &str, request: &Request<Vec<u8>>) -> Result<Asked, Served> {
    let posted = request.method() == Method::POST;
    match path {
        "state" if request.method() == Method::GET => Ok(Asked::State),
        "updates/check" if posted => Ok(Asked::Check),
        "updates/install" if posted => Ok(Asked::Install),
        "updates/automatic" if posted => {
            let body: Option<Value> = serde_json::from_slice(request.body()).ok();
            body.and_then(|body| body.get("on")?.as_bool())
                .map(Asked::Automatic)
                .ok_or_else(|| {
                    let what = "Say whether updates are installed automatically";
                    Served::problem(400, "INVALID_REQUEST", what)
                })
        }
        "channel" if posted => {
            let body: Option<Value> = serde_json::from_slice(request.body()).ok();
            let named = body.as_ref().and_then(|body| body.get("channel")?.as_str());
            named
                .and_then(|name| Channel::from_str(name).ok())
                .map(Asked::Follow)
                .ok_or_else(|| Served::problem(400, "INVALID_REQUEST", "That is no channel"))
        }
        _ => Err(Served::problem(
            404,
            "NOT_FOUND",
            "The program has no such answer",
        )),
    }
}

pub struct Program {
    app: App,
    folder: PathBuf,
    updater: Updater,
    shared: Mutex<Shared>,
    /// Runs when the state changed, so the page can be told.
    changed: Box<dyn Fn() + Send + Sync>,
    /// Runs when an update is installed and the program should start again.
    installed: Box<dyn Fn() + Send + Sync>,
}

impl Program {
    pub fn new(
        app: &App,
        folder: &Path,
        changed: impl Fn() + Send + Sync + 'static,
        installed: impl Fn() + Send + Sync + 'static,
    ) -> Self {
        Self {
            app: app.clone(),
            folder: folder.to_owned(),
            updater: Updater::with_version(&app.id, &app.version),
            shared: Mutex::new(Shared {
                channel: kept_channel(folder),
                automatic: kept_automatic(folder),
                phase: Phase::Idle,
                checked: false,
                available: None,
                ready: None,
                progress: None,
                problem: None,
            }),
            changed: Box::new(changed),
            installed: Box::new(installed),
        }
    }

    fn shared(&self) -> MutexGuard<'_, Shared> {
        self.shared
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    pub fn channel(&self) -> Channel {
        self.shared().channel
    }

    /// The website of the channel the app follows: its accounts and its updates.
    pub fn site(&self) -> Option<String> {
        self.updater.shell(self.channel()).map(str::to_owned)
    }

    /// What the bundled shell is told its environment is, as the website of the channel says it.
    pub fn environment(&self) -> &'static str {
        match self.channel() {
            Channel::Stable => "production",
            Channel::Preview => "staging",
        }
    }

    fn channels(&self) -> Vec<&'static str> {
        let known = [Channel::Stable, Channel::Preview].into_iter();
        known
            .filter(|channel| self.updater.shell(*channel).is_some())
            .map(Channel::as_str)
            .collect()
    }

    pub fn state(&self) -> Value {
        let shared = self.shared();
        let available = shared.available.as_ref().map(|update| {
            let changes: Vec<Value> = update
                .changes
                .iter()
                .map(|change| {
                    json!({"version": change.version, "date": change.date,
                        "added": change.added, "fixed": change.fixed})
                })
                .collect();
            json!({"version": update.version, "size": update.size,
                "installable": update.installable(), "page": update.page, "changes": changes})
        });
        let progress = shared
            .progress
            .map(|progress| json!({"received": progress.received, "total": progress.total}));
        json!({
            "app": self.app.id,
            "name": self.app.name,
            "version": self.app.version,
            "site": self.updater.shell(shared.channel),
            "channel": shared.channel.as_str(),
            "channels": self.channels(),
            "updates": {
                "supported": self.updater.supported(),
                "automatic": shared.automatic,
                "ready": shared.ready,
                "state": shared.phase.name(),
                "checked": shared.checked,
                "available": available,
                "progress": progress,
                "problem": shared.problem,
            },
        })
    }

    /// Asks the channel's site for a newer version. Returns when the answer is in the state.
    /// A `quiet` check is the program's own, now and then: it says nothing when the site cannot
    /// be asked, as on a computer without a connection.
    pub fn check(&self, quiet: bool) {
        if quiet && !self.updater.supported() {
            return;
        }
        let channel = {
            let mut shared = self.shared();
            if shared.phase != Phase::Idle || shared.ready.is_some() {
                return;
            }
            shared.phase = Phase::Checking;
            if !quiet {
                shared.problem = None;
            }
            shared.channel
        };
        (self.changed)();
        let found = self.updater.check(channel);
        {
            let mut shared = self.shared();
            shared.phase = Phase::Idle;
            // A channel chosen while the site was asked has its own answer to come.
            if shared.channel == channel {
                shared.checked |= !quiet || found.is_ok();
                match found {
                    Ok(Check::Available(update)) => shared.available = Some(update),
                    Ok(Check::Current { .. }) => shared.available = None,
                    Err(error) if !quiet => shared.problem = Some(error.to_string()),
                    Err(_) => {}
                }
            }
        }
        (self.changed)();
    }

    /// The program's own look for an update, now and then. It installs what it finds unless the
    /// person wants to be asked, and says nothing: the new version runs from the next start on.
    pub fn keep_current(self: &Arc<Self>) {
        self.check(true);
        if self.shared().automatic {
            self.begin_install(true);
        }
    }

    /// Installs the update that was found and starts it in this version's place, or starts the
    /// one that is installed already. False when there is none.
    pub fn install(self: &Arc<Self>) -> bool {
        if self.shared().ready.is_some() {
            (self.installed)();
            return true;
        }
        self.begin_install(false)
    }

    /// Starts installing the update that was found. False when there is none to install now.
    fn begin_install(self: &Arc<Self>, quiet: bool) -> bool {
        let update = {
            let mut shared = self.shared();
            let ready = shared
                .available
                .as_ref()
                .filter(|update| update.installable());
            let (Phase::Idle, Some(update)) = (shared.phase, ready.cloned()) else {
                return false;
            };
            shared.phase = Phase::Installing;
            shared.problem = None;
            shared.progress = Some(Progress {
                received: 0,
                total: update.size,
            });
            update
        };
        (self.changed)();
        let program = Arc::clone(self);
        let spawned = std::thread::Builder::new()
            .name("update".to_owned())
            .spawn(move || program.install_now(&update, quiet));
        if spawned.is_err() {
            self.ended(Some("The update could not be started.".to_owned()));
        }
        true
    }

    fn install_now(&self, update: &Update, quiet: bool) {
        let mut told = Instant::now();
        let outcome = self.updater.install(update, &mut |progress| {
            self.shared().progress = Some(progress);
            if told.elapsed() >= TOLD_EVERY {
                told = Instant::now();
                (self.changed)();
            }
        });
        match outcome {
            Ok(()) => {
                self.shared().ready = Some(update.version.clone());
                self.ended(None);
                if !quiet {
                    (self.installed)();
                }
            }
            // An update nobody asked for is tried again at the next look.
            Err(_) if quiet => self.ended(None),
            Err(error) => self.ended(Some(error.to_string())),
        }
    }

    fn ended(&self, problem: Option<String>) {
        {
            let mut shared = self.shared();
            shared.phase = Phase::Idle;
            shared.progress = None;
            if shared.ready.is_some() {
                shared.available = None;
            }
            shared.problem = problem;
        }
        (self.changed)();
    }

    /// Follows another channel from now on: its site has the accounts and the updates.
    pub fn follow(&self, channel: Channel) -> io::Result<()> {
        if self.updater.shell(channel).is_none() {
            return Err(io::Error::other(
                "this build knows no site for that channel",
            ));
        }
        keep_channel(&self.folder, channel)?;
        let mut shared = self.shared();
        if shared.channel != channel {
            shared.channel = channel;
            shared.checked = false;
            shared.available = None;
            shared.problem = None;
        }
        Ok(())
    }

    /// Keeps whether updates are installed without asking.
    fn set_automatic(self: &Arc<Self>, automatic: bool) -> io::Result<()> {
        keep_automatic(&self.folder, automatic)?;
        self.shared().automatic = automatic;
        if automatic {
            let program = Arc::clone(self);
            std::thread::spawn(move || program.keep_current());
        }
        Ok(())
    }

    /// Starts the installed version in this one's place. Returns only when that did not work, or
    /// in a test, which installs to a file of its own.
    pub fn restart(&self) {
        if let Err(error) = self.updater.restart() {
            self.shared().problem = Some(error.to_string());
            (self.changed)();
        }
    }

    /// Answers a request to the program. A check answers when it is done.
    pub fn answer(self: &Arc<Self>, asked: Asked) -> Served {
        match asked {
            Asked::State => {}
            Asked::Check => self.check(false),
            Asked::Install => {
                if !self.install() {
                    return Served::problem(
                        409,
                        "INVALID_REQUEST",
                        "There is no update to install",
                    );
                }
            }
            Asked::Automatic(on) => {
                if let Err(error) = self.set_automatic(on) {
                    return Served::problem(500, "INTERNAL", &error.to_string());
                }
            }
            Asked::Follow(channel) => {
                if let Err(error) = self.follow(channel) {
                    return Served::problem(400, "INVALID_REQUEST", &error.to_string());
                }
            }
        }
        Served::json(200, &self.state())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    fn app() -> App {
        App {
            id: "pdf-toolkit".to_owned(),
            name: "PDF toolkit".to_owned(),
            description: String::new(),
            project: "pdf".to_owned(),
            version: "0.1.7".to_owned(),
            build: "0".repeat(32),
            capabilities: Vec::new(),
            telemetry_events: Vec::new(),
        }
    }

    fn folder(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!(
            "openware-window-program-{}-{name}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&folder);
        folder
    }

    fn request(method: &str, body: &str) -> Request<Vec<u8>> {
        Request::builder()
            .method(method)
            .uri("openware://localhost/window/x")
            .body(body.as_bytes().to_vec())
            .unwrap()
    }

    #[test]
    fn the_page_s_requests_are_the_ones_the_program_answers() {
        assert_eq!(asked("state", &request("GET", "")), Ok(Asked::State));
        assert_eq!(
            asked("updates/check", &request("POST", "")),
            Ok(Asked::Check)
        );
        assert_eq!(
            asked("updates/install", &request("POST", "")),
            Ok(Asked::Install)
        );
        assert_eq!(
            asked("channel", &request("POST", r#"{"channel":"preview"}"#)),
            Ok(Asked::Follow(Channel::Preview))
        );
        assert_eq!(
            asked("updates/automatic", &request("POST", r#"{"on":false}"#)),
            Ok(Asked::Automatic(false))
        );
        for (path, method, body, status) in [
            ("updates/automatic", "POST", r#"{"on":"no"}"#, 400),
            ("state", "POST", "", 404),
            ("updates/check", "GET", "", 404),
            ("updates", "POST", "", 404),
            ("channel", "POST", r#"{"channel":"nightly"}"#, 400),
            ("channel", "POST", "preview", 400),
            ("channel", "GET", "", 404),
        ] {
            let refused = asked(path, &request(method, body)).unwrap_err();
            assert_eq!(refused.status, status, "{method} {path}");
        }
    }

    #[test]
    fn the_channel_is_kept_in_the_app_s_folder_and_stable_without_one() {
        let folder = folder("channel");
        assert_eq!(kept_channel(&folder), Channel::Stable);
        keep_channel(&folder, Channel::Preview).unwrap();
        assert_eq!(kept_channel(&folder), Channel::Preview);
        std::fs::write(folder.join(CHANNEL_FILE), "nightly").unwrap();
        assert_eq!(kept_channel(&folder), Channel::Stable);
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn updates_are_automatic_until_the_person_wants_to_be_asked() {
        let folder = folder("updates");
        assert!(kept_automatic(&folder));
        let program = Arc::new(Program::new(&app(), &folder, || {}, || {}));
        let answer = |on| -> Value {
            serde_json::from_slice(&program.answer(Asked::Automatic(on)).body).unwrap()
        };
        assert_eq!(answer(false)["updates"]["automatic"], false);
        assert!(!kept_automatic(&folder));
        assert_eq!(answer(true)["updates"]["automatic"], true);
        assert!(kept_automatic(&folder));
        for on in [true, false] {
            assert_eq!(updates_named(updates_word(on)), Some(on));
        }
        assert_eq!(updates_named("never"), None);
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn a_build_without_sites_says_so_and_changes_nothing() {
        let folder = folder("bare");
        let told = Arc::new(AtomicUsize::new(0));
        let counted = Arc::clone(&told);
        let program = Arc::new(Program::new(
            &app(),
            &folder,
            move || {
                counted.fetch_add(1, Ordering::Relaxed);
            },
            || {},
        ));
        let state = program.state();
        assert_eq!(state["app"], "pdf-toolkit");
        assert_eq!(state["version"], "0.1.7");
        assert_eq!(state["channel"], "stable");
        assert_eq!(state["site"], Value::Null);
        assert_eq!(state["channels"], json!([]));
        assert_eq!(
            state["updates"],
            json!({"supported": false, "automatic": true, "ready": null, "state": "idle", "checked": false,
                "available": null, "progress": null, "problem": null})
        );
        assert_eq!(program.site(), None);
        assert_eq!(program.environment(), "production");

        let checked = program.answer(Asked::Check);
        let checked: Value = serde_json::from_slice(&checked.body).unwrap();
        assert_eq!(checked["updates"]["checked"], true);
        assert!(checked["updates"]["problem"].is_string());
        assert_eq!(told.load(Ordering::Relaxed), 2);

        assert_eq!(program.answer(Asked::Install).status, 409);
        assert_eq!(program.answer(Asked::Follow(Channel::Preview)).status, 400);
        assert_eq!(kept_channel(&folder), Channel::Stable);
        assert!(!folder.exists());
    }
}
