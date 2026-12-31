//! Choosing the audio host, the playback and recording devices and the recording channels in
//! Audio Setup (audio.devices). Playback sends the mix to the chosen playback device, and recording
//! takes what the chosen recording device hears.

mod menu;
mod meters;
mod microphone;
mod speaker;
mod system;
#[cfg(test)]
mod tests;

pub use menu::{audio_setup, rescan_item};
pub use meters::{playback_meter, recording_meter};
pub use system::system;

use crate::model::devices::{Devices, Found};
use crate::model::{project::Project, session::Command, transport::State};
use crate::shared::{decode, json::Json};
use microphone::Microphone;
use openware_native::audio;
use speaker::Speaker;

/// Audio Setup's commands, and the headless session's own commands of the test machine.
/// Meter commands come last.
pub const COMMANDS: [Command; 9] = [
    Command::devices("devices.playback-device", playback_device),
    Command::devices("devices.recording-device", recording_device),
    Command::devices("devices.recording-channels", recording_channels),
    Command::devices("devices.rescan", rescan),
    Command::devices("devices.plug", plug),
    Command::devices("devices.test-input", test_input),
    Command::new("meter.reset-clip", meters::reset_clip),
    Command::new("meter.monitor", meters::monitor),
    Command::new("meter.volume", meters::volume),
];

/// The streams on the chosen devices: what plays goes to the playback device, and what the
/// recording device hears comes into the recording.
#[derive(Default)]
pub struct Streams {
    speaker: Speaker,
    microphone: Microphone,
}

impl Streams {
    /// Follows the transport and the recording, as Speaker and Microphone do; what the recording
    /// device hears goes on to the playback device while audible input monitoring is on.
    pub fn follow(&mut self, project: &mut Project, devices: &Devices) {
        self.speaker.follow(project, devices, self.waiting(project));
        let monitored = self.microphone.follow(project, devices);
        if let Some((rate, heard)) = monitored {
            self.speaker.monitor(&heard, rate);
        }
    }

    /// Whether the recording has to wait for its device, as while a browser asks the person
    /// whether it may listen. What plays beside the recording and its clock wait with it.
    pub fn waiting(&self, project: &Project) -> bool {
        audio::ASKS && self.microphone.waiting(project)
    }
}

/// Chooses the device playback uses, as Audio Setup > Playback Device does.
fn playback_device(devices: &mut Devices, _: &mut Project, args: &Json) -> Result<Json, String> {
    devices.playback = Some(listed(&devices.found.playback, args)?);
    Ok(Json::Null)
}

/// Chooses the device recording uses, as Audio Setup > Recording Device does.
fn recording_device(devices: &mut Devices, _: &mut Project, args: &Json) -> Result<Json, String> {
    devices.recording = Some(listed(&devices.found.recording, args)?);
    Ok(Json::Null)
}

/// The device the `device` argument names, which must be one of those `found`.
fn listed(found: &[String], args: &Json) -> Result<String, String> {
    let name = args
        .get("device")
        .and_then(Json::as_str)
        .unwrap_or_default();
    match found.iter().find(|device| *device == name) {
        Some(device) => Ok(device.clone()),
        None => Err(format!("Audio Setup lists no device named {name}.")),
    }
}

/// Chooses how many channels recording takes, as Audio Setup > Recording Channels does: 1 (Mono)
/// or 2 (Stereo).
fn recording_channels(devices: &mut Devices, _: &mut Project, args: &Json) -> Result<Json, String> {
    let channels = args.get("channels").and_then(Json::as_index);
    let channels = channels.filter(|channels| (1..=2).contains(channels));
    devices.channels = channels.ok_or("Recording takes 1 (Mono) or 2 (Stereo) channels.")?;
    Ok(Json::Null)
}

/// Finds the devices added or removed since the last scan, as Rescan Audio Devices does; it
/// waits while playback runs.
fn rescan(devices: &mut Devices, project: &mut Project, _: &Json) -> Result<Json, String> {
    if project.transport.state != State::Stopped {
        return Err("Audio devices cannot be rescanned while playing.".to_string());
    }
    devices.rescan();
    Ok(Json::Null)
}

/// Gives the test machine a playback or recording device, as plugging one in does; the next scan
/// finds it.
fn plug(devices: &mut Devices, _: &mut Project, args: &Json) -> Result<Json, String> {
    if devices.scan.is_some() {
        return Err("Only the headless session's test machine gains devices.".to_string());
    }
    let name = args.get("name").and_then(Json::as_str).unwrap_or_default();
    let Found {
        playback,
        recording,
    } = &mut devices.machine;
    let kind = match args.get("kind").and_then(Json::as_str) {
        Some("playback") => playback,
        Some("recording") => recording,
        _ => return Err("A device is for playback or for recording.".to_string()),
    };
    kind.push(name.to_string());
    Ok(Json::Null)
}

/// Sets what Test Input plays in a loop: the audio of the one file given.
fn test_input(devices: &mut Devices, _: &mut Project, args: &Json) -> Result<Json, String> {
    let file = args.get("files").and_then(|files| files.as_array().first());
    let path = file
        .and_then(|file| file.get("path"))
        .and_then(Json::as_str);
    let bytes = path.and_then(|path| openware_native::files::read(path).ok());
    let audio = bytes.and_then(|bytes| decode::wav(&bytes));
    let audio = audio.ok_or("Test Input plays one readable audio file.")?;
    devices.input = Some((audio.rate, audio.channels));
    Ok(Json::Null)
}
