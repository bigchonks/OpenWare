//! One run of the Suite app: what the platform offers, what is installed and what is being done.
//!
//! Every call that reaches the network or waits for a program blocks until it is done, so the
//! window makes them on worker threads. The state is only ever locked for a moment.

use std::collections::{BTreeMap, BTreeSet};
use std::process::Child;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::SystemTime;

use suite_native::text::{t, t_with};
use suite_native::updates::{Channel, Check, Listed, Progress, Update, UpdateError, Updater};

use super::folders::{Folders, is_app_id};
use super::library::{Installed, Library};
use super::preferences::Preferences;
use super::rows::{Row, Standing, rows};
use super::{launch, probe, shortcuts};

/// What is being done to an app.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Activity {
    Installing(Progress),
    Removing,
}

/// Where the Suite app's own update stands.
#[derive(Clone, Debug, Default)]
pub enum Own {
    #[default]
    Current,
    Available(Update),
    Installing(Update, Progress),
    Failed(Update, String),
}

struct State {
    preferences: Preferences,
    library: Library,
    catalog: Option<Vec<Listed>>,
    rows: Arc<Vec<Row>>,
    loading: bool,
    problem: Option<String>,
    checked: Option<SystemTime>,
    busy: BTreeMap<String, Activity>,
    failures: BTreeMap<String, String>,
    own: Own,
    started: Vec<(String, Child)>,
}

/// What the window draws a frame from.
#[derive(Clone, Debug)]
pub struct View {
    pub rows: Arc<Vec<Row>>,
    /// Whether the platform is being asked what it offers.
    pub loading: bool,
    /// Why the platform's answer could not be had, when the last try failed.
    pub problem: Option<String>,
    /// When the platform last answered.
    pub checked: Option<SystemTime>,
    pub busy: BTreeMap<String, Activity>,
    /// Why the last thing asked of an app failed, until it is asked again.
    pub failures: BTreeMap<String, String>,
    /// The apps started from this run that are still open.
    pub running: BTreeSet<String>,
    pub preferences: Preferences,
    pub own: Own,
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
        let rows = Arc::new(rows(None, &library, &folders));
        Self {
            own: Updater::new(crate::ID),
            state: Mutex::new(State {
                preferences,
                library,
                catalog: None,
                rows,
                loading: false,
                problem: None,
                checked: None,
                busy: BTreeMap::new(),
                failures: BTreeMap::new(),
                own: Own::Current,
                started: Vec::new(),
            }),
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
            let listed = rows(state.catalog.as_deref(), &state.library, &self.folders);
            state.rows = Arc::new(listed);
            result
        };
        (self.wake)();
        result
    }

    pub fn folders(&self) -> &Folders {
        &self.folders
    }

    /// The Suite app's own version.
    pub fn version(&self) -> &str {
        self.own.current_version()
    }

    /// Whether this build knows a platform to ask: a build that was not packaged knows none.
    pub fn connected(&self) -> bool {
        self.own.supported()
    }

    pub fn view(&self) -> View {
        let mut state = self.state();
        state
            .started
            .retain_mut(|(_, child)| matches!(child.try_wait(), Ok(None)));
        View {
            rows: state.rows.clone(),
            loading: state.loading,
            problem: state.problem.clone(),
            checked: state.checked,
            busy: state.busy.clone(),
            failures: state.failures.clone(),
            running: state.started.iter().map(|(id, _)| id.clone()).collect(),
            preferences: state.preferences.clone(),
            own: state.own.clone(),
        }
    }

    pub fn row(&self, id: &str) -> Option<Row> {
        self.state().rows.iter().find(|row| row.id == id).cloned()
    }

    fn known(&self, id: &str) -> Result<Row, String> {
        self.row(id)
            .ok_or_else(|| t_with("problem.unknown", &[("id", &id)]))
    }

    /// Asks the platform what it offers on the person's channel, and the installed apps that
    /// updated themselves which version they now are.
    pub fn refresh(&self) -> Result<(), String> {
        let (channel, changed) = self.change(|state| {
            state.loading = true;
            let changed = state.library.reconcile(&self.folders);
            (state.preferences.channel, changed)
        });
        for id in changed {
            let version = probe::version_of(&self.folders.app_file(&id));
            self.change(|state| state.library.learn(&id, version));
        }
        let catalog = self.own.catalog(channel);
        let own = self.own.check(channel);
        self.change(|state| {
            state.loading = false;
            if state.preferences.channel != channel {
                // The person changed the channel meanwhile: the answer to that is on its way.
                return Ok(());
            }
            if let Ok(Check::Available(update)) = own {
                if !matches!(state.own, Own::Installing(..)) {
                    state.own = Own::Available(update);
                }
            } else if matches!(state.own, Own::Available(_)) {
                state.own = Own::Current;
            }
            match catalog {
                Ok(apps) => {
                    state.catalog = Some(apps);
                    state.problem = None;
                    state.checked = Some(SystemTime::now());
                    Ok(())
                }
                Err(error) => {
                    let problem = match error {
                        UpdateError::Unsupported => t("problem.unpackaged"),
                        other => other.to_string(),
                    };
                    state.problem = Some(problem.clone());
                    Err(problem)
                }
            }
        })
    }

    /// Marks the app as busy with `activity`, unless something is being done to it already.
    fn begin(&self, row: &Row, activity: Activity) -> Result<(), String> {
        self.change(|state| {
            if state.busy.contains_key(&row.id) {
                return Err(named("problem.busy", &row.name));
            }
            state.failures.remove(&row.id);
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
        let row = self.known(id)?;
        self.begin(
            &row,
            Activity::Installing(Progress {
                received: 0,
                total: row.size,
            }),
        )?;
        let outcome = self.install_now(&row);
        self.end(id, outcome)
    }

    fn install_now(&self, row: &Row) -> Result<String, String> {
        let listed = row
            .listed
            .as_ref()
            .ok_or_else(|| named("problem.withdrawn", &row.name))?;
        if !listed.desktop() {
            return Err(named("problem.browser", &row.name));
        }
        let file = self.folders.app_file(&row.id);
        let kept = self.state().library.get(&row.id).cloned();
        let version = kept.as_ref().and_then(|app| app.version.as_deref());
        let updater = Updater::managing(&row.id, &file, version);
        let update = match updater.offer(listed) {
            Check::Available(update) if update.installable() => update,
            Check::Available(_) => return Err(named("problem.elsewhere", &row.name)),
            Check::Current { .. } if kept.is_some() => {
                return Err(named("problem.current", &row.name));
            }
            Check::Current { .. } => return Err(named("problem.elsewhere", &row.name)),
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
        let mut app = Installed::of(&file, &row.name, Some(update.version.clone()))
            .map_err(|error| detailed("problem.record", &row.name, &error))?;
        app.shortcut = self.shortcut(&row.id, &row.name, kept.as_ref());
        self.change(|state| state.library.set(&row.id, app))
            .map_err(|error| detailed("problem.record", &row.name, &error))?;
        Ok(update.version)
    }

    /// The app's entry in the application menu after an install: a new one where the person
    /// wants entries, replacing the one it had.
    fn shortcut(&self, id: &str, name: &str, kept: Option<&Installed>) -> Option<String> {
        let before = kept.and_then(|app| app.shortcut.clone());
        if !self.state().preferences.shortcuts {
            return before;
        }
        let entry = shortcuts::add(&self.folders, id, name, &self.folders.app_file(id)).ok();
        if let Some(old) = before.as_ref().filter(|old| entry.as_ref() != Some(*old)) {
            shortcuts::remove(&self.folders, old);
        }
        entry.or(before)
    }

    /// Removes the app's program, its folder and its entry in the application menu. The app's
    /// own settings stay, as they do when an app is removed by hand.
    pub fn uninstall(&self, id: &str) -> Result<(), String> {
        let row = self.known(id)?;
        if !row.standing.on_disk() {
            return Err(named("problem.absent", &row.name));
        }
        self.begin(&row, Activity::Removing)?;
        let outcome = self.uninstall_now(&row);
        self.end(id, outcome)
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
        self.change(|state| state.library.remove(&row.id))
            .map_err(|error| detailed("problem.record", &row.name, &error))
    }

    /// Opens the app: starts an installed desktop app, or opens a browser app in the browser.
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
        self.state().started.push((row.id.clone(), child));
        Ok(())
    }

    /// Opens the app's page on the platform, which has its downloads and what is new.
    pub fn open_page(&self, id: &str) -> Result<(), String> {
        let row = self.known(id)?;
        let listed = row
            .listed
            .as_ref()
            .ok_or_else(|| named("problem.withdrawn", &row.name))?;
        self.own
            .open_listed_page(listed)
            .map_err(|error| error.to_string())
    }

    /// Follows another channel from now on. The apps it offers come with the next refresh.
    pub fn set_channel(&self, channel: Channel) {
        self.change(|state| {
            if state.preferences.channel != channel {
                state.preferences.channel = channel;
                state.preferences.save();
                state.catalog = None;
                state.checked = None;
                if !matches!(state.own, Own::Installing(..)) {
                    state.own = Own::Current;
                }
            }
        });
    }

    /// Follows `channel` for this run only, as the command line does when it names one.
    pub fn follow(&self, channel: Channel) {
        self.change(|state| state.preferences.channel = channel);
    }

    pub fn set_theme(&self, theme: &str) {
        self.change(|state| {
            state.preferences.theme = theme.to_owned();
            state.preferences.save();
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
                let file = self.folders.app_file(&id);
                app.shortcut = shortcuts::add(&self.folders, &id, &app.name, &file).ok();
            }
            self.change(|state| {
                // An app removed meanwhile gets no record back.
                if state.library.get(&id).is_some() {
                    let _ = state.library.set(&id, app);
                }
            });
        }
    }

    /// Installs the Suite app's own update and starts the new version, which ends this one. It
    /// returns only when that failed, or when the update can only be had from its page, which
    /// it then opens.
    pub fn update_own(&self) -> Result<(), String> {
        let update = self.change(|state| match state.own.clone() {
            Own::Available(update) | Own::Failed(update, _) => {
                let none = Progress {
                    received: 0,
                    total: update.size,
                };
                state.own = Own::Installing(update.clone(), none);
                Some(update)
            }
            Own::Current | Own::Installing(..) => None,
        });
        let Some(update) = update else {
            return Ok(());
        };
        let outcome = self.update_own_now(&update);
        self.change(|state| {
            state.own = match &outcome {
                Ok(()) => Own::Available(update),
                Err(problem) => Own::Failed(update, problem.clone()),
            };
        });
        outcome
    }

    fn update_own_now(&self, update: &Update) -> Result<(), String> {
        if !update.installable() {
            return self
                .own
                .open_page(update)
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
            .and_then(|()| self.own.restart())
            .map_err(|error| error.to_string())
    }
}
