//! In-app updates: asks the platform for a newer version, verifies it and installs it.
//!
//! Every call blocks until it is done, so call them from a worker thread, never from the thread
//! that draws the interface.

mod catalog;
mod feed;
mod fetch;
mod install;
#[cfg(test)]
mod tests;
mod verify;

use std::cmp::Ordering;
use std::fmt;
use std::path::{Path, PathBuf};
use std::str::FromStr;

use crate::settings::{self, Settings};
pub use catalog::Listed;
use feed::{Download, Feed};
use install::Place;

/// Which releases an app follows: Stable is production, Preview is staging.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
pub enum Channel {
    #[default]
    Stable,
    Preview,
}

impl Channel {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Stable => "stable",
            Self::Preview => "preview",
        }
    }
}

impl fmt::Display for Channel {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// The text given to `Channel::from_str` names no channel.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct UnknownChannel(pub String);

impl fmt::Display for UnknownChannel {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} is not an update channel.", self.0)
    }
}

impl std::error::Error for UnknownChannel {}

impl FromStr for Channel {
    type Err = UnknownChannel;

    fn from_str(text: &str) -> Result<Self, Self::Err> {
        match text {
            "stable" => Ok(Self::Stable),
            "preview" => Ok(Self::Preview),
            other => Err(UnknownChannel(other.to_owned())),
        }
    }
}

/// What one version changed, in the words of the product spec.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Change {
    pub version: String,
    /// When the version was made, as an ISO 8601 date and time, or empty.
    pub date: String,
    pub added: Vec<String>,
    pub fixed: Vec<String>,
}

/// A newer version the platform offers.
#[derive(Clone, Debug)]
pub struct Update {
    pub version: String,
    /// The versions newer than the running one, newest first.
    pub changes: Vec<Change>,
    /// The download's size in bytes, or 0 when there is none for this system.
    pub size: u64,
    /// The app's page on the platform, which has every download.
    pub page: String,
    download: Option<Download>,
    verifiable: bool,
    /// Whether the feed came over plain HTTP from a site on this computer.
    local_site: bool,
}

impl Update {
    /// Whether `Updater::install` can install it: it has a signed download for this system and
    /// the build has the key to verify it. Otherwise offer `Updater::open_page`.
    pub fn installable(&self) -> bool {
        self.verifiable
            && self
                .download
                .as_ref()
                .is_some_and(|d| d.signature.is_some())
    }
}

/// What a check found.
#[derive(Clone, Debug)]
pub enum Check {
    /// The running version is the newest on the channel, or newer.
    Current {
        version: String,
    },
    Available(Update),
}

/// How much of a download has arrived, in bytes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Progress {
    pub received: u64,
    pub total: u64,
}

/// Why a check or an install did not finish. `Display` gives a sentence a dialog can show.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum UpdateError {
    /// This build has no update site for the channel, or no key to verify updates with.
    Unsupported,
    Network(String),
    Feed(String),
    /// The download is not signed, or not by the owner's key.
    Signature,
    /// The downloaded file is not the one that was signed.
    Checksum,
    Install(String),
}

impl fmt::Display for UpdateError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unsupported => f.write_str(
                "This build cannot update itself. Download the newest version from the website.",
            ),
            Self::Network(detail) => {
                write!(f, "The update server could not be reached: {detail}.")
            }
            Self::Feed(detail) => {
                write!(f, "The update information could not be read: {detail}.")
            }
            Self::Signature => {
                f.write_str("The update is not signed by the publisher, so it was not installed.")
            }
            Self::Checksum => {
                f.write_str("The downloaded update is damaged, so it was not installed.")
            }
            Self::Install(detail) => write!(f, "The update could not be installed: {detail}."),
        }
    }
}

impl std::error::Error for UpdateError {}

/// A copy of an app that another program keeps: where its binary is, and its version.
#[derive(Clone, Debug)]
struct Copy {
    target: PathBuf,
    version: Option<String>,
}

/// Checks for and installs updates of one tool.
#[derive(Clone, Debug)]
pub struct Updater {
    tool: String,
    settings: Settings,
    /// The running binary, where the process first found it.
    exe: Option<&'static Path>,
    /// Set when the updater keeps another app's binary and not the running one.
    copy: Option<Copy>,
}

impl Updater {
    /// An updater for the tool with this id, as in its `tool.yaml`.
    pub fn new(tool_id: &str) -> Self {
        Self::with_settings(tool_id, settings::current().clone())
    }

    /// An updater for a program that runs a version it was not compiled with: the desktop window
    /// of a browser app has the version of the app it carries.
    pub fn with_version(tool_id: &str, version: &str) -> Self {
        let mut settings = settings::current().clone();
        version.clone_into(&mut settings.version);
        Self::with_settings(tool_id, settings)
    }

    pub(crate) fn with_settings(tool_id: &str, settings: Settings) -> Self {
        Self {
            tool: tool_id.to_owned(),
            settings,
            exe: install::running_binary(),
            copy: None,
        }
    }

    /// An updater for a copy of the app `tool_id` that this program keeps at `target`, as the
    /// Openware app keeps the apps it installs. `installed` is that copy's version, or `None` while
    /// there is no copy, when every version the platform offers is available. `install` writes
    /// the verified program to `target`, making its folder first, and replaces what is there.
    /// The running program is never touched, so `restart` has nothing to start.
    pub fn managing(tool_id: &str, target: &Path, installed: Option<&str>) -> Self {
        Self::with_settings(tool_id, settings::current().clone()).keeping(target, installed)
    }

    pub(crate) fn keeping(mut self, target: &Path, installed: Option<&str>) -> Self {
        self.copy = Some(Copy {
            target: target.to_owned(),
            version: installed.map(str::to_owned),
        });
        self
    }

    /// Whether this build can update itself: it was packaged with an update site and the key
    /// that verifies updates.
    pub fn supported(&self) -> bool {
        let sites = self.settings.stable.is_some() || self.settings.preview.is_some();
        sites && self.settings.public_key.is_some()
    }

    /// The running version, or for a kept copy its version, which is empty while there is none.
    pub fn current_version(&self) -> &str {
        match &self.copy {
            Some(copy) => copy.version.as_deref().unwrap_or_default(),
            None => &self.settings.version,
        }
    }

    fn site(&self, channel: Channel) -> Option<&str> {
        match channel {
            Channel::Stable => self.settings.stable.as_deref(),
            Channel::Preview => self.settings.preview.as_deref(),
        }
    }

    /// Asks the channel's site which version it offers.
    pub fn check(&self, channel: Channel) -> Result<Check, UpdateError> {
        let site = self.site(channel).ok_or(UpdateError::Unsupported)?;
        let body = fetch::feed(site, &self.tool)?;
        let found = feed::parse(&self.tool, &body)?;
        Ok(self.offered(found, fetch::is_local(site)))
    }

    /// Every app of the channel's release, in the platform's order. The program that asks is
    /// not among them: it reads its own updates with `check`.
    pub fn catalog(&self, channel: Channel) -> Result<Vec<Listed>, UpdateError> {
        self.read_catalog(channel, &self.fetch_catalog(channel)?)
    }

    /// The catalog as the channel's site sends it, for a program that keeps it between runs and
    /// reads it with `read_catalog`.
    pub fn fetch_catalog(&self, channel: Channel) -> Result<String, UpdateError> {
        let site = self.site(channel).ok_or(UpdateError::Unsupported)?;
        fetch::catalog(site, &self.tool)
    }

    /// The apps a catalog of the channel's site lists, as `catalog` gives them.
    pub fn read_catalog(&self, channel: Channel, body: &str) -> Result<Vec<Listed>, UpdateError> {
        let site = self.site(channel).ok_or(UpdateError::Unsupported)?;
        let mut apps = catalog::parse(body, fetch::is_local(site))?;
        apps.retain(|app| app.id != self.tool);
        Ok(apps)
    }

    /// What `check` gives, for an app the catalog lists, without a request of its own.
    pub fn offer(&self, listed: &Listed) -> Check {
        self.offered(listed.feed.clone(), listed.local_site)
    }

    /// What a feed offers this updater: `local_site` says the feed came over plain HTTP from a
    /// site on this computer.
    fn offered(&self, found: Feed, local_site: bool) -> Check {
        let current = self.current_version();
        let newer = |version: &str| feed::compare(version, current) == Ordering::Greater;
        // A copy that is not there yet takes any version, also 0.0.0.
        let wanted = |version: &str| {
            newer(version) || self.copy.as_ref().is_some_and(|c| c.version.is_none())
        };
        let Some(version) = found.version.filter(|version| wanted(version)) else {
            return Check::Current {
                version: current.to_owned(),
            };
        };
        let mut changes: Vec<Change> = found
            .changes
            .into_iter()
            .filter(|change| newer(&change.version))
            .filter(|change| feed::compare(&change.version, &version) != Ordering::Greater)
            .collect();
        changes.sort_by(|a, b| feed::compare(&b.version, &a.version));
        let download = found.downloads.into_iter().find(|download| {
            download.os == std::env::consts::OS && download.arch == std::env::consts::ARCH
        });
        Check::Available(Update {
            version,
            changes,
            size: download.as_ref().map_or(0, |download| download.size),
            page: found.page,
            download,
            verifiable: self.settings.public_key.is_some(),
            local_site,
        })
    }

    /// Verifies the update's signature, downloads it, checks the file and puts it in the running
    /// binary's place. `progress` hears how much has arrived. The running binary stays as it was
    /// unless every step passes. Call `restart` afterwards: on Linux the process cannot install
    /// again until it has.
    pub fn install(
        &self,
        update: &Update,
        progress: &mut dyn FnMut(Progress),
    ) -> Result<(), UpdateError> {
        let key = self
            .settings
            .public_key
            .as_deref()
            .ok_or(UpdateError::Unsupported)?;
        let download = update.download.as_ref().ok_or_else(|| {
            UpdateError::Feed("the update has no download for this system".to_owned())
        })?;
        verify::check_signature(key, &self.tool, &update.version, download)?;
        if !fetch::allowed_from(update.local_site, &download.url) {
            return Err(fetch::refused(&download.url));
        }
        let (target, place) = self.place().ok_or_else(|| {
            UpdateError::Install("the app's own file could not be found".to_owned())
        })?;
        install::install(download, &self.tool, target, place, progress)
    }

    /// Where an install puts the program: a kept copy's place, a test's stand-in, or the
    /// running binary.
    fn place(&self) -> Option<(&Path, Place)> {
        if let Some(copy) = &self.copy {
            return Some((&copy.target, Place::Copy));
        }
        if let Some(stand_in) = self.settings.target.as_deref() {
            return Some((stand_in, Place::StandIn));
        }
        self.exe.map(|exe| (exe, Place::Running))
    }

    /// Starts the installed version with the arguments this one was started with and ends this
    /// process, so it returns only when the new version could not be started.
    pub fn restart(&self) -> Result<(), UpdateError> {
        if self.copy.is_some() {
            return Err(UpdateError::Install(
                "a kept copy is started by the program that keeps it".to_owned(),
            ));
        }
        if self.settings.target.is_some() {
            return Ok(());
        }
        let exe = self.exe.ok_or_else(|| {
            UpdateError::Install("the app's own file could not be found".to_owned())
        })?;
        install::restart(exe)
    }

    /// Opens the app's page on the platform in the browser, for an update that cannot be
    /// installed from inside the app.
    pub fn open_page(&self, update: &Update) -> Result<(), UpdateError> {
        self.browse(update.local_site, &update.page)
    }

    /// Opens the page of an app the catalog lists, which has its downloads and what is new.
    pub fn open_listed_page(&self, listed: &Listed) -> Result<(), UpdateError> {
        self.browse(listed.local_site, &listed.page)
    }

    /// Opens a browser app the catalog lists, in the browser. A desktop app has no such
    /// address, which is a problem.
    pub fn open_in_browser(&self, listed: &Listed) -> Result<(), UpdateError> {
        self.browse(
            listed.local_site,
            listed.open.as_deref().unwrap_or_default(),
        )
    }

    /// The address of the channel's site, the platform's website for that channel, without a
    /// slash at its end. `None` when this build knows none, or one it may not talk to: only
    /// HTTPS, and plain HTTP on this computer, are allowed.
    pub fn shell(&self, channel: Channel) -> Option<&str> {
        self.site(channel)
            .filter(|site| fetch::allowed(site))
            .map(|site| site.trim_end_matches('/'))
    }

    /// Opens a page of the channel's site in the browser. `path` starts with a slash and may
    /// carry a query. Test settings open nothing.
    pub fn open_site_page(&self, channel: Channel, path: &str) -> Result<(), UpdateError> {
        let site = self.shell(channel).ok_or(UpdateError::Unsupported)?;
        if self.settings.target.is_some() {
            return Ok(());
        }
        install::open_in_browser(&format!("{site}{path}"))
    }

    /// Opens an address a feed named, when that feed may name it. Test settings open nothing.
    fn browse(&self, local_site: bool, address: &str) -> Result<(), UpdateError> {
        if !fetch::allowed_from(local_site, address) {
            return Err(UpdateError::Feed("it names no page for the app".to_owned()));
        }
        if self.settings.target.is_some() {
            return Ok(());
        }
        install::open_in_browser(address)
    }
}
