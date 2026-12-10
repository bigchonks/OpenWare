//! What Software Update shows: the installed version, the channel it reads, what the last check
//! found, and how much of an update's download has arrived. The version, the check and the
//! installation come from the openware-native crate.

use crate::model::settings;
use crate::shared::json::Json::{self, Bool, Null};
use openware_native::updates::{Change, Channel, Progress, Update};
use std::sync::{Arc, Mutex, PoisonError};

/// The tool's id on the platform, as in its tool.yaml.
pub const TOOL: &str = "audio-editor-native";

/// The editor's name, as About and Software Update show it with the version.
pub const NAME: &str = "Audio editor";

/// The setting that keeps the chosen channel between sessions.
const CHANNEL: &str = "updateChannel";

/// What Software Update says about the channel's newest version.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum Status {
    /// No check has run yet.
    #[default]
    Unchecked,
    /// This build is the channel's newest.
    Current,
    /// A newer version is offered.
    Available,
    /// The offered version has replaced this build and waits for the restart.
    Installed,
}

impl Status {
    /// The status as the session's state names it.
    pub fn name(self) -> &'static str {
        match self {
            Status::Unchecked => "unchecked",
            Status::Current => "current",
            Status::Available => "available",
            Status::Installed => "installed",
        }
    }
}

#[derive(Clone, Debug, Default)]
pub struct Updates {
    /// The channel Software Update reads, kept between sessions.
    pub channel: Channel,
    pub status: Status,
    /// The version the last check offered, until a check finds this build current.
    pub offered: Option<Update>,
    /// How much of the offered version's download has arrived, shared with the worker thread
    /// that downloads it.
    pub progress: Arc<Mutex<Option<Progress>>>,
}

impl Updates {
    /// Software Update as it opens, on the channel chosen in an earlier session or else Stable.
    pub fn kept() -> Updates {
        let channel = settings::load(CHANNEL).and_then(|name| name.parse().ok());
        Updates {
            channel: channel.unwrap_or_default(),
            ..Updates::default()
        }
    }

    /// Chooses the channel Software Update reads, and keeps the choice for later sessions.
    pub fn choose(&mut self, channel: Channel) {
        self.channel = channel;
        settings::save(CHANNEL, channel.as_str());
    }

    /// Whether Update and Restart can install the offered version now.
    pub fn can_install(&self) -> bool {
        let installable = self.offered.as_ref().is_some_and(Update::installable);
        self.status == Status::Available && installable
    }

    /// How much of the download has arrived, while one runs.
    pub fn downloaded(&self) -> Option<Progress> {
        *self.progress.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn set_downloaded(&self, progress: Option<Progress>) {
        *self.progress.lock().unwrap_or_else(PoisonError::into_inner) = progress;
    }

    /// The versions What's new lists: those after this build's, newest first.
    pub fn changes(&self) -> &[Change] {
        self.offered.as_ref().map_or(&[], |update| &update.changes)
    }

    /// Software Update as the session's state gives it.
    pub fn state(&self) -> Json {
        let offered = self.offered.as_ref();
        let version = offered.map_or(Null, |update| update.version.as_str().into());
        let installable = offered.is_some_and(Update::installable);
        let change = |change: &Change| {
            let list = |items: &[String]| items.iter().map(String::as_str).collect();
            Json::object([
                ("version", change.version.as_str().into()),
                ("added", list(&change.added)),
                ("fixed", list(&change.fixed)),
            ])
        };
        Json::object([
            ("installed", openware_native::version().into()),
            ("channel", self.channel.as_str().into()),
            ("status", self.status.name().into()),
            ("version", version),
            ("changes", self.changes().iter().map(change).collect()),
            ("installable", Bool(installable)),
        ])
    }
}
