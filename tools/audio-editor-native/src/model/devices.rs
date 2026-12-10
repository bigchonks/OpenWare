//! Audio Setup's devices: those the machine has, those the last scan found, the ones playback and
//! recording use, and what the test machine's Test Input plays.

use crate::model::{project::Project, session::Acts, session::Command};
use crate::shared::json::Json::{self, Null, Number};

/// What a command does to Audio Setup's devices and the project with its arguments: playing keeps
/// some devices from changing, and recording takes from them into the project.
pub type RunDevices = fn(&mut Devices, &mut Project, &Json) -> Result<Json, String>;

impl Command {
    /// A command of Audio Setup.
    pub const fn devices(id: &'static str, run: RunDevices) -> Command {
        let run = Acts::OnDevices(run);
        Command { id, run }
    }
}

/// Recording Channels: each choice's name and its number of channels.
pub const CHANNELS: [(&str, usize); 2] = [("1 (Mono)", 1), ("2 (Stereo)", 2)];

/// Devices by name: those that play, then those that record.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Found {
    pub playback: Vec<String>,
    pub recording: Vec<String>,
}

/// The audio host and its devices, as Audio Setup lists and chooses them.
#[derive(Clone, Debug)]
pub struct Devices {
    /// The audio host whose devices these are, such as ALSA.
    pub host: String,
    /// The devices the machine has now, which the next scan finds.
    pub machine: Found,
    /// Reads the system's devices at a scan; None for the test machine, whose devices are
    /// `machine`.
    pub scan: Option<fn() -> Found>,
    /// The devices found at the last scan, which Audio Setup lists.
    pub found: Found,
    /// The device playback uses, or None when there is none.
    pub playback: Option<String>,
    /// The device recording uses, or None when there is none.
    pub recording: Option<String>,
    /// Recording Channels: 1 (Mono) or 2 (Stereo).
    pub channels: usize,
    /// What Test Input plays in a loop: its rate and its samples, one list per channel. It is
    /// silent until it is given audio.
    pub input: Option<(u32, Vec<Vec<f32>>)>,
}

impl Devices {
    /// The test machine's devices, Test Output and Test Input, both found and chosen.
    pub fn test() -> Devices {
        let machine = Found {
            playback: vec!["Test Output".to_string()],
            recording: vec!["Test Input".to_string()],
        };
        Devices::found_on("Test".to_string(), machine, None)
    }

    /// The devices `scan` finds on the system's audio `host`, the first of each kind chosen.
    pub fn system(host: String, scan: fn() -> Found) -> Devices {
        Devices::found_on(host, scan(), Some(scan))
    }

    fn found_on(host: String, machine: Found, scan: Option<fn() -> Found>) -> Devices {
        let mut devices = Devices {
            host,
            found: Found::default(),
            machine,
            scan,
            playback: None,
            recording: None,
            channels: 2,
            input: None,
        };
        devices.rescan();
        devices
    }

    /// Finds the devices added or removed since the last scan. A chosen device that is gone gives
    /// way to the first one found.
    pub fn rescan(&mut self) {
        if let Some(scan) = self.scan {
            self.machine = scan();
        }
        self.found = self.machine.clone();
        let keep = |chosen: &mut Option<String>, found: &[String]| {
            if !chosen.as_ref().is_some_and(|name| found.contains(name)) {
                *chosen = found.first().cloned();
            }
        };
        keep(&mut self.playback, &self.found.playback);
        keep(&mut self.recording, &self.found.recording);
    }

    /// Devices as the session's state gives them: AudioDevices in
    /// packages/tool-sdk/src/headless/audio.ts.
    pub fn state(&self) -> Json {
        let names = |names: &[String]| names.iter().map(String::as_str).collect();
        let chosen = |name: &Option<String>| name.as_deref().map_or(Null, Json::from);
        Json::object([
            ("playback", names(&self.found.playback)),
            ("recording", names(&self.found.recording)),
            ("playbackDevice", chosen(&self.playback)),
            ("recordingDevice", chosen(&self.recording)),
            ("recordingChannels", Number(self.channels as f64)),
        ])
    }
}
