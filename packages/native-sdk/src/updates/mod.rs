//! In-app updates: asks the platform for a newer version, verifies it and installs it.
//!
//! Every call blocks until it is done, so call them from a worker thread, never from the thread
//! that draws the interface.

mod feed;
mod fetch;
mod install;
#[cfg(test)]
mod tests;
mod verify;

use std::cmp::Ordering;
use std::fmt;
use std::path::Path;
use std::str::FromStr;

use crate::settings::{self, Settings};
use feed::Download;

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

/// Checks for and installs updates of one tool.
#[derive(Clone, Debug)]
pub struct Updater {
    tool: String,
    settings: Settings,
    /// The running binary, where the process first found it.
    exe: Option<&'static Path>,
}

impl Updater {
    /// An updater for the tool with this id, as in its `tool.yaml`.
    pub fn new(tool_id: &str) -> Self {
        Self::with_settings(tool_id, settings::current().clone())
    }

    pub(crate) fn with_settings(tool_id: &str, settings: Settings) -> Self {
        Self {
            tool: tool_id.to_owned(),
            settings,
            exe: install::running_binary(),
        }
    }

    /// Whether this build can update itself: it was packaged with an update site and the key
    /// that verifies updates.
    pub fn supported(&self) -> bool {
        let sites = self.settings.stable.is_some() || self.settings.preview.is_some();
        sites && self.settings.public_key.is_some()
    }

    pub fn current_version(&self) -> &str {
        &self.settings.version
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
        let current = self.current_version();
        let newer = |version: &str| feed::compare(version, current) == Ordering::Greater;
        let Some(version) = found.version.filter(|version| newer(version)) else {
            return Ok(Check::Current {
                version: current.to_owned(),
            });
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
        Ok(Check::Available(Update {
            version,
            changes,
            size: download.as_ref().map_or(0, |download| download.size),
            page: found.page,
            download,
            verifiable: self.settings.public_key.is_some(),
            local_site: fetch::is_local(site),
        }))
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
        let stand_in = self.settings.target.as_deref();
        let target = stand_in.or(self.exe).ok_or_else(|| {
            UpdateError::Install("the app's own file could not be found".to_owned())
        })?;
        install::install(download, &self.tool, target, stand_in.is_some(), progress)
    }

    /// Starts the installed version with the arguments this one was started with and ends this
    /// process, so it returns only when the new version could not be started.
    pub fn restart(&self) -> Result<(), UpdateError> {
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
        if !fetch::allowed_from(update.local_site, &update.page) {
            return Err(UpdateError::Feed("it names no page for the app".to_owned()));
        }
        if self.settings.target.is_some() {
            return Ok(());
        }
        install::open_in_browser(&update.page)
    }
}
