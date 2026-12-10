//! The system's audio devices, as its audio host lists them.

use crate::model::devices::{Devices, Found};
use cpal::traits::{DeviceTrait, HostTrait};
use cpal::{
    BufferSize, Device, Host, StreamConfig, SupportedBufferSize, SupportedStreamConfigRange,
};

/// The system's audio host and the devices it has, its default devices chosen.
pub fn system() -> Devices {
    let host = cpal::default_host().id().name().to_string();
    Devices::system(host, scan)
}

/// The names of the devices the system's audio host has now, its default device first: those
/// that play, then those that record.
fn scan() -> Found {
    let host = cpal::default_host();
    Found {
        playback: names(host.default_output_device(), host.output_devices()),
        recording: names(host.default_input_device(), host.input_devices()),
    }
}

/// Each device's name once, in order, `default` first.
fn names(
    default: Option<Device>,
    devices: Result<impl Iterator<Item = Device>, cpal::Error>,
) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for device in default.into_iter().chain(devices.into_iter().flatten()) {
        let name = device
            .description()
            .map(|description| description.name().to_string());
        if let Some(name) = name.ok().filter(|name| !names.contains(name)) {
            names.push(name);
        }
    }
    names
}

/// The system's playback device of that name, as the last scan listed it.
pub(super) fn playback_device(name: &str) -> Option<Device> {
    let host: Host = cpal::default_host();
    named(name, host.default_output_device(), host.output_devices())
}

/// The system's recording device of that name, as the last scan listed it.
pub(super) fn recording_device(name: &str) -> Option<Device> {
    let host: Host = cpal::default_host();
    named(name, host.default_input_device(), host.input_devices())
}

/// The device called `name`: `default` when it is, else the first of `devices` that is.
fn named(
    name: &str,
    default: Option<Device>,
    devices: Result<impl Iterator<Item = Device>, cpal::Error>,
) -> Option<Device> {
    let named = |device: &Device| device.description().is_ok_and(|found| found.name() == name);
    default.filter(named).or_else(|| devices.ok()?.find(named))
}

/// The stream configuration of `range` at `rate` Hz, or at its highest rate when it has not
/// that one, with a buffer `milliseconds` long, as near as the device allows.
pub(super) fn stream_config(
    range: SupportedStreamConfigRange,
    rate: u32,
    milliseconds: f64,
) -> StreamConfig {
    let limits = match range.buffer_size() {
        SupportedBufferSize::Range { min, max } => Some((*min, *max)),
        SupportedBufferSize::Unknown => None,
    };
    let config = range.try_with_sample_rate(rate);
    let mut config = config
        .unwrap_or_else(|| range.with_max_sample_rate())
        .config();
    let frames = (f64::from(config.sample_rate) * milliseconds / 1000.0) as u32;
    let fixed = |(min, max): (u32, u32)| BufferSize::Fixed(frames.clamp(min, max));
    config.buffer_size = limits.map_or(BufferSize::Default, fixed);
    config
}
