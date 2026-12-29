//! One run of the Openware app: what the platform offers, what is installed and what is being done.
//!
//! Every call that reaches the network or waits for a program blocks until it is done, so the
//! window makes them on worker threads. The state is only ever locked for a moment.

use std::collections::{BTreeMap, BTreeSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::SystemTime;

use openware_native::handoff;
use openware_native::text::{t, t_with};
use openware_native::updates::{Channel, Check, Listed, Progress, Update, UpdateError, Updater};

use openware_window::browser;

use super::account::{self, Account, Attempt, Checked, Kept, Problem};
use super::catalog;
use super::folders::{Folders, is_app_id};
use super::library::{Installed, Library};
use super::preferences::Preferences;
use super::rows::{Row, Standing, rows};
use super::shortcuts::Entry;
use super::{launch, link, probe, shortcuts, window};

/// What is being done to an app.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Activity {
    Installing(Progress),
    Removing,
}

/// Where the Openware app's own update stands.
#[derive(Clone, Debug, Default)]
pub enum Own {
    #[default]
    Current,
    Available(Update),
    Installing(Update, Progress),
    Failed(Update, String),
    /// This version is installed and runs from the next start on. Nothing more is installed until
    /// then: a program that replaced its own file cannot do it again.
    Ready(String),
}

/// A sign-in that waits for the browser.
struct Signing {
    /// The page the browser was sent to.
    address: String,
    cancelled: Arc<AtomicBool>,
}

struct State {
    preferences: Preferences,
    kept: Option<Kept>,
    signing: Option<Signing>,
    account_problem: Option<String>,
    library: Library,
    catalog: Option<Vec<Listed>>,
    rows: Arc<Vec<Row>>,
    loading: bool,
    problem: Option<String>,
    checked: Option<SystemTime>,
    busy: BTreeMap<String, Activity>,
    failures: BTreeMap<String, String>,
    notices: BTreeMap<String, String>,
    own: Own,
    running: BTreeSet<String>,
    /// The versions installed without asking since the platform last answered, by app, so that one
    /// that fails is not tried again and again.
    tried: BTreeSet<(String, String)>,
}

impl State {
    fn list(&mut self, folders: &Folders) {
        self.rows = Arc::new(rows(self.catalog.as_deref(), &self.library, folders));
    }

    /// Lists the apps the platform last named on the person's channel, until it answers again.
    fn recall(&mut self, folders: &Folders, own: &Updater) {
        let channel = self.preferences.channel;
        let site = own.shell(channel);
        let kept = site.and_then(|site| catalog::load(&folders.state, channel, site));
        let read = kept.and_then(|kept| Some((own.read_catalog(channel, &kept.body).ok()?, kept)));
        let (apps, checked) = read.map(|(apps, kept)| (apps, kept.checked)).unzip();
        self.catalog = apps;
        self.checked = checked;
    }
}

/// What the window draws a frame from.
#[derive(Clone, Debug)]
pub struct View {
    pub rows: Arc<Vec<Row>>,
    /// Whether the platform is being asked what it offers and which version the Openware app is at.
    pub loading: bool,
    /// Why the platform's answer could not be had, when the last try failed.
    pub problem: Option<String>,
    /// When the platform last answered.
    pub checked: Option<SystemTime>,
    pub busy: BTreeMap<String, Activity>,
    /// Why the last thing asked of an app failed, until it is asked again.
    pub failures: BTreeMap<String, String>,
    /// What an installed app still needs before it opens, until it is installed again.
    pub notices: BTreeMap<String, String>,
    /// The installed apps that are open, whoever opened them.
    pub running: BTreeSet<String>,
    pub preferences: Preferences,
    pub own: Own,
    /// Who is signed in.
    pub account: Option<Account>,
    /// The address the browser was sent to, while a sign-in waits for it.
    pub signing_in: Option<String>,
    /// Why the last sign-in failed, or that the session ended, until the person has read it.
    pub account_problem: Option<String>,
}

pub struct Session {
    folders: Folders,
    own: Updater,
    state: Mutex<State>,
    wake: Box<dyn Fn() + Send + Sync>,
}

fn named(key: &str, name: &str) -> String {
    t_with(key, &[("name", &name)])
}

fn detailed(key: &str, name: &str, detail: &dyn std::fmt::Display) -> String {
    t_with(key, &[("name", &name), ("detail", detail)])
}

/// Why an install failed, with what the person can do about a program that is open.
fn install_problem(name: &str, error: &UpdateError) -> String {
    match error {
        UpdateError::Install(_) => format!("{error} {}", named("problem.close", name)),
        other => other.to_string(),
    }
}

/// How many hundredths of a download have arrived. The window hears of each hundredth, not of
/// each part that arrives.
fn hundredths(progress: Progress) -> u64 {
    progress.received * 100 / progress.total.max(1)
}

impl Session {
    /// A session over the person's folders. `wake` is called, from any thread, whenever what
    /// [`Session::view`] gives has changed.
    pub fn open(folders: Folders, wake: impl Fn() + Send + Sync + 'static) -> Self {
        let preferences = Preferences::load(&folders.state);
        let library = Library::load(&folders.state);
        let own = Updater::new(crate::ID);
        // A session is only ever used at a site this build was made for.
        let kept = account::load(&folders.state).filter(|kept| {
            [Channel::Stable, Channel::Preview]
                .iter()
                .any(|channel| own.shell(*channel) == Some(kept.site()))
        });
        let mut state = State {
            preferences,
            kept,
            signing: None,
            account_problem: None,
            library,
            catalog: None,
            rows: Arc::default(),
            loading: false,
            problem: None,
            checked: None,
            busy: BTreeMap::new(),
            failures: BTreeMap::new(),
            notices: BTreeMap::new(),
            own: Own::Current,
            running: BTreeSet::new(),
            tried: BTreeSet::new(),
        };
        state.recall(&folders, &own);
        state.list(&folders);
        Self {
            own,
            state: Mutex::new(state),
            folders,
            wake: Box::new(wake),
        }
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Changes the state, lists the apps again and tells the window.
    fn change<R>(&self, change: impl FnOnce(&mut State) -> R) -> R {
        let result = {
            let mut state = self.state();
            let result = change(&mut state);
            state.list(&self.folders);
            result
        };
        (self.wake)();
        result
    }

    /// The website of the channel the person follows, when this build knows one.
    pub fn site(&self) -> Option<String> {
        let channel = self.state().preferences.channel;
        self.own.shell(channel).map(str::to_owned)
    }

    /// The channels this build knows a website for.
    pub fn channels(&self) -> Vec<Channel> {
        let known = [Channel::Stable, Channel::Preview].into_iter();
        known.filter(|c| self.own.shell(*c).is_some()).collect()
    }

    /// The session kept for `site`. One for another site is not sent there.
    pub fn session_at(&self, site: &str) -> Option<Kept> {
        self.state().kept.clone().filter(|kept| kept.site() == site)
    }

    pub fn folders(&self) -> &Folders {
        &self.folders
    }

    /// The Openware app's own version.
    pub fn version(&self) -> &str {
        self.own.current_version()
    }

    /// Whether this build knows a platform to ask: a build that was not packaged knows none.
    pub fn connected(&self) -> bool {
        self.own.supported()
    }

    /// Looks which installed apps are open, and whether an app signed the person out or in: the
    /// apps use this session too. The window hears of a change.
    pub fn look(&self) {
        let ids: Vec<String> = self
            .state()
            .library
            .iter()
            .map(|(id, _)| id.clone())
            .collect();
        let is_open = |id: &String| link::is_open(id, &self.folders.app_file(id));
        let open: BTreeSet<String> = ids.into_iter().filter(is_open).collect();
        let changed = {
            let mut state = self.state();
            // Read under the lock, so a sign-in that ends now is not taken for a sign-out.
            let kept = account::load(&self.folders.state);
            let same = |one: &Kept, other: &Kept| one.same_session(other);
            let signed_out = state.kept.is_some()
                && !kept
                    .as_ref()
                    .zip(state.kept.as_ref())
                    .is_some_and(|(a, b)| same(a, b));
            if signed_out {
                state.kept = kept;
            }
            let changed = signed_out || state.running != open;
            state.running = open;
            changed
        };
        if changed {
            (self.wake)();
        }
    }

    pub fn view(&self) -> View {
        let state = self.state();
        View {
            rows: state.rows.clone(),
            loading: state.loading,
            problem: state.problem.clone(),
            checked: state.checked,
            busy: state.busy.clone(),
            failures: state.failures.clone(),
            notices: state.notices.clone(),
            running: state.running.clone(),
            preferences: state.preferences.clone(),
            own: state.own.clone(),
            account: state.kept.as_ref().map(|kept| kept.account.clone()),
            signing_in: state.signing.as_ref().map(|s| s.address.clone()),
            account_problem: state.account_problem.clone(),
        }
    }

    pub fn row(&self, id: &str) -> Option<Row> {
        self.state().rows.iter().find(|row| row.id == id).cloned()
    }

    fn known(&self, id: &str) -> Result<Row, String> {
        self.row(id)
            .ok_or_else(|| t_with("problem.unknown", &[("id", &id)]))
    }

    /// Asks the platform what it offers on the person's channel and whether it has a newer Openware
    /// app, and the installed apps that updated themselves which version they now are. The three
    /// are asked beside each other, so the apps are listed the moment the platform names them.
    pub fn refresh(&self) -> Result<(), String> {
        let (channel, changed) = self.change(|state| {
            state.loading = true;
            state.tried.clear();
            let changed = state.library.reconcile(&self.folders);
            (state.preferences.channel, changed)
        });
        let catalog = std::thread::scope(|scope| {
            scope.spawn(|| self.check_own(channel));
            scope.spawn(|| {
                for id in changed {
                    let version = probe::version_of(&self.folders.app_file(&id));
                    self.change(|state| state.library.learn(&id, version));
                }
            });
            self.ask_catalog(channel)
        });
        if let Ok(apps) = &catalog {
            self.record_installed(apps);
        }
        self.change(|state| state.loading = false);
        catalog.map(drop)
    }

    /// Asks the platform which apps it offers on `channel`, lists them and keeps the answer for
    /// the next session.
    fn ask_catalog(&self, channel: Channel) -> Result<Vec<Listed>, String> {
        let fetched = self.own.fetch_catalog(channel);
        let read = fetched.and_then(|body| Ok((self.own.read_catalog(channel, &body)?, body)));
        let checked = SystemTime::now();
        let listed = self.change(|state| {
            // After the person changed the channel, the answer to that is on its way.
            let asked = state.preferences.channel == channel;
            match read {
                Ok((apps, body)) => {
                    if asked {
                        state.catalog = Some(apps.clone());
                        state.problem = None;
                        state.checked = Some(checked);
                    }
                    Ok((apps, body))
                }
                Err(error) => {
                    let problem = match error {
                        UpdateError::Unsupported => t("problem.unpackaged"),
                        other => other.to_string(),
                    };
                    if asked {
                        state.problem = Some(problem.clone());
                    }
                    Err(problem)
                }
            }
        });
        let (apps, body) = listed?;
        if let Some(site) = self.own.shell(channel) {
            let kept = catalog::Kept { body, checked };
            catalog::keep(&self.folders.state, channel, site, &kept);
        }
        Ok(apps)
    }

    /// Asks the platform whether it has a newer Openware app on `channel`.
    fn check_own(&self, channel: Channel) {
        let own = self.own.check(channel);
        self.change(|state| {
            if state.preferences.channel != channel {
                return;
            }
            if let Ok(Check::Available(update)) = own {
                if !matches!(state.own, Own::Installing(..) | Own::Ready(_)) {
                    state.own = Own::Available(update);
                }
            } else if matches!(state.own, Own::Available(_)) {
                state.own = Own::Current;
            }
        });
    }

    /// Leaves the app's record in its folder: its name and the files it opens, by which other
    /// apps find it when they have a file for it. An install succeeds without one.
    fn record(&self, id: &str, listed: &Listed, version: &str) {
        let known = handoff::Record {
            id,
            name: &listed.name,
            project: &listed.project,
            version,
            opens: &listed.opens,
        };
        let _ = handoff::record(&self.folders.app_folder(id), &known);
    }

    /// Brings the records of the installed apps up to what the catalog says of them now.
    fn record_installed(&self, apps: &[Listed]) {
        let installed: Vec<(String, String)> = {
            let state = self.state();
            let versions = state.library.iter();
            versions
                .map(|(id, app)| (id.clone(), app.version.clone().unwrap_or_default()))
                .collect()
        };
        for (id, version) in installed {
            if let Some(listed) = apps.iter().find(|listed| listed.id == id) {
                self.record(&id, listed, &version);
            }
        }
    }

    /// Marks the app as busy with `activity`, unless something is being done to it already.
    fn begin(&self, row: &Row, activity: Activity) -> Result<(), String> {
        self.change(|state| {
            if state.busy.contains_key(&row.id) {
                return Err(named("problem.busy", &row.name));
            }
            state.failures.remove(&row.id);
            state.notices.remove(&row.id);
            state.busy.insert(row.id.clone(), activity);
            Ok(())
        })
    }

    /// Ends what was being done to the app, keeping why it failed when it did.
    fn end<R>(&self, id: &str, outcome: Result<R, String>) -> Result<R, String> {
        self.change(|state| {
            state.busy.remove(id);
            if let Err(problem) = &outcome {
                state.failures.insert(id.to_owned(), problem.clone());
            }
        });
        outcome
    }

    /// Installs the app, or updates it to the version the platform offers, and returns that
    /// version. Only a download the owner signed for this app is ever installed.
    pub fn install(&self, id: &str) -> Result<String, String> {
        let row = self.begin_install(id)?;
        self.finish_install(&row)
    }

    /// The first half of [`Session::install`]: from now on the app shows as being installed.
    pub fn begin_install(&self, id: &str) -> Result<Row, String> {
        let row = self.known(id)?;
        let progress = Progress {
            received: 0,
            total: row.size,
        };
        self.begin(&row, Activity::Installing(progress))?;
        Ok(row)
    }

    pub fn finish_install(&self, row: &Row) -> Result<String, String> {
        let outcome = self.install_now(row);
        self.end(&row.id, outcome)
    }

    fn install_now(&self, row: &Row) -> Result<String, String> {
        let listed = row
            .listed
            .as_ref()
            .ok_or_else(|| named("problem.withdrawn", &row.name))?;
        let file = self.folders.app_file(&row.id);
        let kept = self.state().library.get(&row.id).cloned();
        let version = kept.as_ref().and_then(|app| app.version.as_deref());
        let browser = listed.open.is_some();
        let unavailable = if browser {
            "problem.browser"
        } else {
            "problem.elsewhere"
        };
        let updater = Updater::managing(&row.id, &file, version);
        let update = match updater.offer(listed) {
            Check::Available(update) if update.installable() => update,
            Check::Current { .. } if kept.is_some() => {
                return Err(named("problem.current", &row.name));
            }
            Check::Available(_) | Check::Current { .. } => {
                return Err(named(unavailable, &row.name));
            }
        };
        let mut shown = 0;
        let mut progress = |progress: Progress| {
            let hundredths = hundredths(progress);
            if hundredths != shown {
                shown = hundredths;
                self.change(|state| {
                    state
                        .busy
                        .insert(row.id.clone(), Activity::Installing(progress));
                });
            }
        };
        updater
            .install(&update, &mut progress)
            .map_err(|error| install_problem(&row.name, &error))?;
        self.record(&row.id, listed, &update.version);
        let mut notice = None;
        // A native tool can have a page in the browser too: only a window carries its app.
        let window = link::is_window(&file);
        if window {
            // The window writes its app's icon for the menu, and follows the Openware app's channel.
            // One that does neither is installed all the same: its entry then has no icon, and it
            // follows the channel it followed before.
            let _ = window::icon(&file);
            let preferences = self.state().preferences.clone();
            let _ = window::follow(&file, preferences.channel);
            let _ = window::keep_updated(&file, preferences.automatic);
            if cfg!(target_os = "linux") && probe::version_of(&file).is_none() {
                notice = Some(t("problem.webkit"));
            }
        }
        let mut app = Installed::of(&file, &row.name, Some(update.version.clone()))
            .map_err(|error| detailed("problem.record", &row.name, &error))?;
        app.window = window;
        app.shortcut = self.shortcut(&row.id, &app, kept.as_ref());
        self.change(|state| {
            if let Some(notice) = notice {
                state.notices.insert(row.id.clone(), notice);
            }
            state.library.set(&row.id, app)
        })
        .map_err(|error| detailed("problem.record", &row.name, &error))?;
        Ok(update.version)
    }

    /// Adds the installed app to the application menu. A window gets the icon it drew, when it
    /// drew one.
    fn add_entry(&self, id: &str, app: &Installed) -> Option<String> {
        let file = self.folders.app_file(id);
        let icon = window::icon_file(&self.folders.app_folder(id));
        let entry = Entry {
            id,
            name: &app.name,
            file: &file,
            icon: Some(icon.as_path()).filter(|icon| app.window && icon.is_file()),
            window: app.window,
        };
        shortcuts::add(&self.folders, &entry).ok()
    }

    /// The app's entry in the application menu after an install: a new one where the person
    /// wants entries, replacing the one it had.
    fn shortcut(&self, id: &str, app: &Installed, kept: Option<&Installed>) -> Option<String> {
        let before = kept.and_then(|app| app.shortcut.clone());
        if !self.state().preferences.shortcuts {
            return before;
        }
        let entry = self.add_entry(id, app);
        if let Some(old) = before.as_ref().filter(|old| entry.as_ref() != Some(*old)) {
            shortcuts::remove(&self.folders, old);
        }
        entry.or(before)
    }

    /// Removes the app's program, its folder and its entry in the application menu. The app's
    /// own settings stay, as they do when an app is removed by hand.
    pub fn uninstall(&self, id: &str) -> Result<(), String> {
        let row = self.begin_uninstall(id)?;
        self.finish_uninstall(&row)
    }

    /// The first half of [`Session::uninstall`]: from now on the app shows as being removed.
    pub fn begin_uninstall(&self, id: &str) -> Result<Row, String> {
        let row = self.known(id)?;
        if !row.standing.on_disk() {
            return Err(named("problem.absent", &row.name));
        }
        self.begin(&row, Activity::Removing)?;
        Ok(row)
    }

    pub fn finish_uninstall(&self, row: &Row) -> Result<(), String> {
        let outcome = self.uninstall_now(row);
        self.end(&row.id, outcome)
    }

    fn uninstall_now(&self, row: &Row) -> Result<(), String> {
        let folder = self.folders.app_folder(&row.id);
        if is_app_id(&row.id) && folder.exists() {
            std::fs::remove_dir_all(&folder)
                .map_err(|error| detailed("problem.remove", &row.name, &error))?;
        }
        let kept = self.state().library.get(&row.id).cloned();
        if let Some(entry) = kept.and_then(|app| app.shortcut) {
            shortcuts::remove(&self.folders, &entry);
        }
        self.change(|state| {
            state.notices.remove(&row.id);
            state.library.remove(&row.id)
        })
        .map_err(|error| detailed("problem.record", &row.name, &error))
    }

    /// Opens the app: starts an installed app, or opens a browser app that is not installed in
    /// the browser.
    pub fn start(&self, id: &str) -> Result<(), String> {
        let row = self.known(id)?;
        let outcome = self.start_now(&row);
        self.change(|state| match &outcome {
            Ok(()) => state.failures.remove(id),
            Err(problem) => state.failures.insert(id.to_owned(), problem.clone()),
        });
        outcome
    }

    fn start_now(&self, row: &Row) -> Result<(), String> {
        if row.standing == Standing::Browser {
            let listed = row.listed.as_ref();
            let opened = listed.map(|listed| self.own.open_in_browser(listed));
            return opened.unwrap_or(Ok(())).map_err(|error| error.to_string());
        }
        if !row.standing.on_disk() {
            return Err(named("problem.absent", &row.name));
        }
        let child = launch::start(&self.folders.app_file(&row.id))
            .map_err(|error| detailed("problem.start", &row.name, &error))?;
        // Waited for on a thread of its own, so an ended app leaves nothing behind.
        std::thread::spawn(move || {
            let mut child = child;
            let _ = child.wait();
        });
        Ok(())
    }

    /// Follows another channel from now on. The apps it last offered are listed until the next
    /// refresh has the platform's answer.
    /// The installed desktop versions of browser apps hear of it from [`Session::tell_channel`].
    pub fn set_channel(&self, channel: Channel) {
        self.change(|state| {
            if state.preferences.channel != channel {
                state.preferences.channel = channel;
                state.preferences.save();
                state.recall(&self.folders, &self.own);
                if !matches!(state.own, Own::Installing(..) | Own::Ready(_)) {
                    state.own = Own::Current;
                }
            }
        });
    }

    /// The programs of the installed desktop versions of browser apps, and the person's choices.
    fn windows(&self) -> (Vec<PathBuf>, Preferences) {
        let state = self.state();
        let windows = state.library.iter().filter(|(_, app)| app.window);
        let files = windows.map(|(id, _)| self.folders.app_file(id)).collect();
        (files, state.preferences.clone())
    }

    /// Tells every installed desktop version of a browser app to follow the person's channel:
    /// its website for the account, and where its updates come from. Each program is waited for.
    pub fn tell_channel(&self) {
        let (windows, preferences) = self.windows();
        for file in windows {
            // A program that does not take it follows the channel it followed before, until
            // its next install tells it again.
            let _ = window::follow(&file, preferences.channel);
        }
    }

    /// Keeps whether newer versions are installed without asking.
    pub fn set_automatic(&self, on: bool) {
        self.change(|state| {
            state.preferences.automatic = on;
            state.preferences.save();
        });
    }

    /// Tells the installed desktop versions of browser apps the same: each updates itself while it
    /// is open. Each program is waited for.
    pub fn tell_automatic(&self) {
        let (windows, preferences) = self.windows();
        for file in windows {
            let _ = window::keep_updated(&file, preferences.automatic);
        }
    }

    /// Installs the newer versions that disturb nobody, unless the person wants to be asked: of
    /// the installed apps that are closed, and of the Openware app, whose new version runs from
    /// the next start on. One that fails says nothing and is tried again once the platform has
    /// answered again. The app it had stays as it was.
    pub fn keep_current(&self) {
        for id in self.due() {
            if link::is_open(&id, &self.folders.app_file(&id)) {
                continue;
            }
            if self.once(&id, self.row(&id).and_then(|row| row.version))
                && self.install(&id).is_err()
            {
                self.change(|state| state.failures.remove(&id));
            }
        }
        let own = {
            let state = self.state();
            match &state.own {
                Own::Available(update) if state.preferences.automatic && update.installable() => {
                    Some((update.clone(), update.version.clone()))
                }
                _ => None,
            }
        };
        let Some((update, version)) = own else {
            return;
        };
        if self.once(crate::ID, Some(version)) && self.update_own().is_err() {
            self.change(|state| state.own = Own::Available(update));
        }
    }

    /// The installed apps with a newer version that may be installed without asking.
    fn due(&self) -> Vec<String> {
        let state = self.state();
        let rows = state.rows.iter().filter(|_| state.preferences.automatic);
        rows.filter(|row| row.standing == Standing::Outdated && !state.busy.contains_key(&row.id))
            .map(|row| row.id.clone())
            .collect()
    }

    /// Whether this version of the app is tried for the first time since the platform answered.
    fn once(&self, id: &str, version: Option<String>) -> bool {
        let tried = (id.to_owned(), version.unwrap_or_default());
        self.state().tried.insert(tried)
    }

    /// Follows `channel` for this run only, as the command line does when it names one.
    pub fn follow(&self, channel: Channel) {
        self.change(|state| {
            state.preferences.channel = channel;
            state.recall(&self.folders, &self.own);
        });
    }

    /// Gives every installed app an entry in the application menu, or takes them all out.
    pub fn set_shortcuts(&self, on: bool) {
        let installed: Vec<(String, Installed)> = self.change(|state| {
            state.preferences.shortcuts = on;
            state.preferences.save();
            state
                .library
                .iter()
                .map(|(id, app)| (id.clone(), app.clone()))
                .collect()
        });
        for (id, mut app) in installed {
            if let Some(entry) = app.shortcut.take() {
                shortcuts::remove(&self.folders, &entry);
            }
            if on {
                app.shortcut = self.add_entry(&id, &app);
            }
            self.change(|state| {
                // An app removed meanwhile gets no record back.
                if state.library.get(&id).is_some() {
                    let _ = state.library.set(&id, app);
                }
            });
        }
    }

    /// Installs the Openware app's own update. True when the new version can be started in this
    /// one's place, also when it was installed before, false when there is none, or it can only be had from its page, which then opens.
    pub fn update_own(&self) -> Result<bool, String> {
        let update = self.change(|state| match state.own.clone() {
            Own::Available(update) | Own::Failed(update, _) => {
                let none = Progress {
                    received: 0,
                    total: update.size,
                };
                state.own = Own::Installing(update.clone(), none);
                Some(update)
            }
            Own::Current | Own::Installing(..) | Own::Ready(_) => None,
        });
        let Some(update) = update else {
            return Ok(matches!(self.state().own, Own::Ready(_)));
        };
        let outcome = self.update_own_now(&update);
        self.change(|state| {
            state.own = match &outcome {
                Ok(true) => Own::Ready(update.version.clone()),
                Ok(false) => Own::Available(update),
                Err(problem) => Own::Failed(update, problem.clone()),
            };
        });
        outcome
    }

    fn update_own_now(&self, update: &Update) -> Result<bool, String> {
        if !update.installable() {
            return self
                .own
                .open_page(update)
                .map(|()| false)
                .map_err(|error| error.to_string());
        }
        let mut shown = 0;
        let mut progress = |progress: Progress| {
            let hundredths = hundredths(progress);
            if hundredths != shown {
                shown = hundredths;
                self.change(|state| state.own = Own::Installing(update.clone(), progress));
            }
        };
        self.own
            .install(update, &mut progress)
            .map(|()| true)
            .map_err(|error| error.to_string())
    }

    /// Starts the installed version in this one's place. Returns only when that did not work.
    pub fn restart_own(&self) {
        let _ = self.own.restart();
    }
}

/// Signing in to the person's Openware account. The Openware app makes the session and keeps it, and the
/// installed apps use it from there (`openware_window::shared`).
impl Session {
    /// Signs in through the browser: opens the website's page for it, waits until the person has
    /// agreed there, and keeps the session. `announce` hears the address the browser was sent
    /// to, for a person who has to open it themselves. Blocks until the sign-in ends, at most
    /// five minutes.
    pub fn sign_in(&self, announce: &mut dyn FnMut(&str)) -> Result<Account, String> {
        let (attempt, cancelled) = self.begin_sign_in()?;
        announce(&attempt.address());
        // A browser that does not open is no reason to stop: the address can be opened by hand.
        let _ = browser::open(&attempt.address());
        let outcome = attempt.finish(&self.folders.state, &cancelled);
        self.change(|state| {
            state.signing = None;
            match outcome {
                Ok(kept) => {
                    let account = kept.account.clone();
                    state.kept = Some(kept);
                    Ok(account)
                }
                Err(problem) => {
                    if let Problem::Failed(reason) = &problem {
                        state.account_problem = Some(reason.clone());
                    }
                    Err(problem.to_string())
                }
            }
        })
    }

    fn begin_sign_in(&self) -> Result<(Attempt, Arc<AtomicBool>), String> {
        let channel = {
            let state = self.state();
            // A session for the other channel's website makes way for one on this channel's.
            let site = self.own.shell(state.preferences.channel);
            let kept = state.kept.as_ref();
            if let Some(kept) = kept.filter(|kept| Some(kept.site()) == site) {
                return Err(named("account.problem.signed-in", &kept.account.user.name));
            }
            if state.signing.is_some() {
                return Err(t("account.problem.busy"));
            }
            state.preferences.channel
        };
        let begun = match self.own.shell(channel) {
            Some(site) => Attempt::begin(site).map_err(|problem| problem.to_string()),
            None => Err(t("problem.unpackaged")),
        };
        self.change(|state| match begun {
            Ok(attempt) => {
                // Another sign-in may have begun while this one made its secrets.
                if state.signing.is_some() {
                    return Err(t("account.problem.busy"));
                }
                let cancelled = Arc::<AtomicBool>::default();
                state.account_problem = None;
                state.signing = Some(Signing {
                    address: attempt.address(),
                    cancelled: cancelled.clone(),
                });
                Ok((attempt, cancelled))
            }
            Err(problem) => {
                state.account_problem = Some(problem.clone());
                Err(problem)
            }
        })
    }

    /// Stops waiting for the browser.
    pub fn cancel_sign_in(&self) {
        if let Some(signing) = &self.state().signing {
            signing.cancelled.store(true, Ordering::Relaxed);
        }
    }

    /// Opens the browser again on the page of the sign-in that waits.
    pub fn reopen_sign_in(&self) {
        let waiting = self.state().signing.as_ref().map(|s| s.address.clone());
        if let Some(address) = waiting {
            let _ = browser::open(&address);
        }
    }

    /// Signs out: forgets the session on this computer and ends it at the accounts service.
    /// True when the service was told. When it could not be, the session there ends by itself.
    pub fn sign_out(&self) -> Result<bool, String> {
        let kept = self.change(|state| {
            state.account_problem = None;
            account::forget(&self.folders.state);
            state.kept.take()
        });
        kept.map(|kept| account::end(&kept))
            .ok_or_else(|| t("account.problem.nobody"))
    }

    /// Asks the accounts service whether the kept session still holds. One that ended is
    /// forgotten; one that could not be asked about is kept, so the app works offline.
    pub fn check_account(&self) {
        let Some(kept) = self.state().kept.clone() else {
            return;
        };
        let checked = account::check(&kept);
        self.change(|state| {
            // The person signed out, or in again, while the service was asked.
            let Some(now) = state.kept.as_mut().filter(|now| now.same_session(&kept)) else {
                return;
            };
            match checked {
                Checked::Holds(account) if now.account != account => {
                    now.account = account;
                    let _ = account::keep(&self.folders.state, now);
                }
                Checked::Ended => {
                    state.kept = None;
                    account::forget(&self.folders.state);
                    state.account_problem = Some(t("account.ended"));
                }
                Checked::Holds(_) | Checked::Unknown => {}
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A computer with the desktop version of the PDF toolkit and the wave editor installed.
    fn computer(name: &str) -> Folders {
        let root =
            std::env::temp_dir().join(format!("openware-session-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let folders = Folders {
            state: root.join("state"),
            apps: root.join("apps"),
            menu: root.join("menu"),
        };
        let mut library = Library::load(&folders.state);
        for (id, name, window) in [
            ("pdf-toolkit", "PDF toolkit", true),
            ("wave-editor", "Wave editor", false),
        ] {
            let file = folders.app_file(id);
            std::fs::create_dir_all(folders.app_folder(id)).unwrap();
            #[cfg(unix)]
            window::tests::stand_in(&file);
            #[cfg(not(unix))]
            std::fs::write(&file, b"program").unwrap();
            let mut app = Installed::of(&file, name, Some("0.1.2".to_owned())).unwrap();
            app.window = window;
            library.set(id, app).unwrap();
        }
        let folder = folders.app_folder("pdf-toolkit");
        std::fs::write(window::icon_file(&folder), b"icon").unwrap();
        folders
    }

    /// The channel the stand-in of `id` was last told to follow.
    #[cfg(unix)]
    fn told(folders: &Folders, id: &str) -> Option<String> {
        let noted = std::fs::read_to_string(folders.app_folder(id).join("channel")).ok()?;
        Some(noted.trim().to_owned())
    }

    #[cfg(unix)]
    #[test]
    fn another_channel_is_told_to_every_installed_desktop_version_of_a_browser_app() {
        let folders = computer("channel");
        let session = Session::open(folders.clone(), || {});
        let rows = session.view().rows;
        let kinds: Vec<_> = rows
            .iter()
            .map(|row| (row.id.as_str(), row.browser))
            .collect();
        assert_eq!(kinds, [("pdf-toolkit", true), ("wave-editor", false)]);

        session.set_channel(Channel::Preview);
        assert_eq!(told(&folders, "pdf-toolkit"), None);
        session.tell_channel();
        assert_eq!(told(&folders, "pdf-toolkit").as_deref(), Some("preview"));
        // A desktop app keeps its own channel, which the person chooses in the app.
        assert_eq!(told(&folders, "wave-editor"), None);
        session.set_channel(Channel::Stable);
        session.tell_channel();
        assert_eq!(told(&folders, "pdf-toolkit").as_deref(), Some("stable"));
        std::fs::remove_dir_all(folders.apps.parent().unwrap()).unwrap();
    }

    #[cfg(not(windows))]
    #[test]
    fn a_window_s_menu_entry_has_the_icon_it_drew() {
        let folders = computer("entries");
        let session = Session::open(folders.clone(), || {});
        session.set_shortcuts(true);
        let entry = |id: &str| {
            std::fs::read_to_string(folders.menu.join(format!("openware-{id}.desktop"))).unwrap()
        };
        let icon = window::icon_file(&folders.app_folder("pdf-toolkit"));
        let pdf = entry("pdf-toolkit");
        assert!(pdf.contains(&format!("Icon={}\n", icon.display())), "{pdf}");
        assert!(
            pdf.contains("StartupWMClass=openware-pdf-toolkit\n"),
            "{pdf}"
        );
        let wave = entry("wave-editor");
        assert!(
            !wave.contains("Icon=") && !wave.contains("StartupWMClass"),
            "{wave}"
        );
        assert!(wave.contains(" %F\n"), "{wave}");

        session.set_shortcuts(false);
        assert_eq!(std::fs::read_dir(&folders.menu).unwrap().count(), 0);
        std::fs::remove_dir_all(folders.apps.parent().unwrap()).unwrap();
    }
}
