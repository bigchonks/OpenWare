//! Sound: playing to one of the computer's devices, and recording from one. A browser page plays to
//! the device the browser uses and lists that one alone. It records through Openware, which asks the
//! person first, so there a recording hears nothing until they allowed it ([`ASKS`]).
//!
//! Samples are 32-bit floats from -1 to 1, the channels of each frame one after another.

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{
    BufferSize, Device, SampleFormat, Stream, StreamConfig, SupportedBufferSize,
    SupportedStreamConfigRange,
};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

#[cfg(target_arch = "wasm32")]
#[path = "audio/browser.rs"]
mod recorder;
#[cfg(not(target_arch = "wasm32"))]
#[path = "audio/desktop.rs"]
mod recorder;

/// Whether the person may be asked before [`record`] hears anything, as in a browser. A tool then
/// waits for [`Recording::started`] with what goes on beside the recording.
pub const ASKS: bool = cfg!(target_arch = "wasm32");

/// The devices the computer has now, each by its name, the one the system uses first.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Devices {
    pub playback: Vec<String>,
    pub recording: Vec<String>,
}

/// How a stream sends or hears sound.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Format {
    /// Frames a second.
    pub rate: u32,
    pub channels: usize,
}

/// What a tool would like of a stream. The device decides, so read the stream's [`Format`].
#[derive(Clone, Copy, Debug)]
pub struct Wanted {
    pub rate: u32,
    /// How long a piece of sound the device takes or gives at once, in milliseconds.
    pub buffer: f64,
}

/// A piece of sound a device heard.
#[derive(Clone, Copy, Debug)]
pub struct Heard<'a> {
    pub samples: &'a [f32],
    /// When it was captured, after the stream's first piece.
    pub at: Duration,
}

/// The name of the system that carries the sound, such as `ALSA`.
pub fn system() -> String {
    cpal::default_host().id().name().to_owned()
}

/// Lists the devices.
pub fn devices() -> Devices {
    let host = cpal::default_host();
    Devices {
        playback: names(host.default_output_device(), host.output_devices()),
        recording: recorder::devices(),
    }
}

/// The format [`play`] sends the device called `device`, to get the sound ready in before it plays.
pub fn playback_format(device: &str, wanted: Wanted) -> Result<Format, String> {
    let host = cpal::default_host();
    let device = named(device, host.default_output_device(), host.output_devices())?;
    let ranges = device.supported_output_configs().map_err(text)?;
    Ok(format_of(&config(ranges, wanted)?))
}

/// Sound on its way to a device. It stops when dropped.
pub struct Playback {
    stream: Stream,
    format: Format,
    lost: Arc<AtomicBool>,
}

/// Plays on the device called `device`. `fill` writes each next piece of sound, for the format it
/// is given, and runs apart from the interface: it never waits for a file or a lock held long.
pub fn play(
    device: &str,
    wanted: Wanted,
    mut fill: impl FnMut(&mut [f32], Format) + Send + 'static,
) -> Result<Playback, String> {
    let host = cpal::default_host();
    let device = named(device, host.default_output_device(), host.output_devices())?;
    let ranges = device.supported_output_configs().map_err(text)?;
    let config = config(ranges, wanted)?;
    let format = format_of(&config);
    let (lost, failed) = lost();
    let send = move |samples: &mut [f32], _: &cpal::OutputCallbackInfo| fill(samples, format);
    let stream = device.build_output_stream(config, send, failed, None);
    let stream = stream.map_err(text)?;
    stream.play().map_err(text)?;
    Ok(Playback {
        stream,
        format,
        lost,
    })
}

impl Playback {
    pub fn format(&self) -> Format {
        self.format
    }

    /// Holds the sound where it is, or goes on from there.
    pub fn pause(&self, paused: bool) -> Result<(), String> {
        let done = match paused {
            true => self.stream.pause(),
            false => self.stream.play(),
        };
        done.map_err(text)
    }

    /// Whether the device stopped taking sound, as when it is unplugged.
    pub fn lost(&self) -> bool {
        self.lost.load(Ordering::Relaxed)
    }
}

/// Why a recording hears nothing, or nothing more.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Problem {
    /// The person did not allow it.
    Refused,
    /// There is no such device.
    Missing,
    /// The device cannot be used, or stopped, as when it is unplugged.
    Lost,
}

/// Sound on its way from a device. It stops when dropped.
pub struct Recording(recorder::Stream);

/// Records from the device called `device`. `hear` takes each piece of sound, apart from the
/// interface as `fill` of [`play`] is.
pub fn record(
    device: &str,
    wanted: Wanted,
    hear: impl FnMut(Heard<'_>, Format) + Send + 'static,
) -> Result<Recording, String> {
    recorder::record(device, wanted, hear).map(Recording)
}

impl Recording {
    pub fn format(&self) -> Format {
        self.0.format()
    }

    /// Whether the device is heard, which takes until the person allowed it where [`ASKS`] is true.
    pub fn started(&self) -> bool {
        self.0.started()
    }

    /// Why the recording hears nothing, or nothing more.
    pub fn problem(&self) -> Option<Problem> {
        self.0.problem()
    }
}

fn text(error: cpal::Error) -> String {
    error.to_string()
}

fn lost() -> (Arc<AtomicBool>, impl FnMut(cpal::Error) + Send + 'static) {
    let lost = Arc::new(AtomicBool::new(false));
    let told = Arc::clone(&lost);
    (lost, move |_| told.store(true, Ordering::Relaxed))
}

fn names(
    default: Option<Device>,
    devices: Result<impl Iterator<Item = Device>, cpal::Error>,
) -> Vec<String> {
    let mut names = Vec::new();
    for device in default.into_iter().chain(devices.into_iter().flatten()) {
        let name = name_of(&device);
        names.extend(name.filter(|name| !names.contains(name)));
    }
    names
}

fn name_of(device: &Device) -> Option<String> {
    let description = device.description().ok()?;
    Some(description.name().to_owned())
}

fn named(
    name: &str,
    default: Option<Device>,
    devices: Result<impl Iterator<Item = Device>, cpal::Error>,
) -> Result<Device, String> {
    let named = |device: &Device| name_of(device).is_some_and(|found| found == name);
    default
        .filter(named)
        .or_else(|| devices.ok()?.find(named))
        .ok_or_else(|| format!("There is no device named {name}"))
}

fn format_of(config: &StreamConfig) -> Format {
    Format {
        rate: config.sample_rate,
        channels: usize::from(config.channels),
    }
}

/// The channels a stream has where the device offers a choice.
const STEREO: u16 = 2;

/// The format of floats a device takes that is nearest to what is wanted: one with the wanted rate
/// before any without it, then the one nearest to stereo. Without the rate it has its highest.
fn config(
    ranges: impl Iterator<Item = SupportedStreamConfigRange>,
    wanted: Wanted,
) -> Result<StreamConfig, String> {
    let range = ranges
        .filter(|range| range.sample_format() == SampleFormat::F32)
        .min_by_key(|range| {
            let rates = range.min_sample_rate()..=range.max_sample_rate();
            let highest = std::cmp::Reverse(range.max_sample_rate());
            (
                !rates.contains(&wanted.rate),
                range.channels().abs_diff(STEREO),
                highest,
            )
        })
        .ok_or("The device takes no 32-bit float sound")?;
    let limits = match range.buffer_size() {
        SupportedBufferSize::Range { min, max } => Some((*min, *max)),
        SupportedBufferSize::Unknown => None,
    };
    let mut config = range
        .try_with_sample_rate(wanted.rate)
        .unwrap_or_else(|| range.with_max_sample_rate())
        .config();
    let frames = (f64::from(config.sample_rate) * wanted.buffer / 1000.0) as u32;
    config.buffer_size = limits.map_or(BufferSize::Default, |(min, max)| {
        BufferSize::Fixed(frames.clamp(min, max.max(min)))
    });
    Ok(config)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn range(
        format: SampleFormat,
        rates: (u32, u32),
        buffer: (u32, u32),
    ) -> SupportedStreamConfigRange {
        let (min, max) = buffer;
        let buffer = SupportedBufferSize::Range { min, max };
        SupportedStreamConfigRange::new(2, rates.0, rates.1, buffer, format)
    }

    const WANTED: Wanted = Wanted {
        rate: 44_100,
        buffer: 100.0,
    };

    #[test]
    fn a_stream_takes_the_wanted_rate_and_buffer_where_the_device_has_them() {
        let ranges = [
            range(SampleFormat::I16, (8_000, 96_000), (1, 10_000)),
            range(SampleFormat::F32, (8_000, 96_000), (1, 10_000)),
        ];
        let made = config(ranges.into_iter(), WANTED).unwrap();
        assert_eq!((made.sample_rate, made.channels), (44_100, 2));
        assert_eq!(made.buffer_size, BufferSize::Fixed(4_410));
    }

    #[test]
    fn a_stream_takes_stereo_at_the_wanted_rate_wherever_a_device_lists_it() {
        // A browser lists each rate and number of channels as a range of its own.
        let made = |channels, rate| {
            let buffer = SupportedBufferSize::Range { min: 1, max: 9_999 };
            SupportedStreamConfigRange::new(channels, rate, rate, buffer, SampleFormat::F32)
        };
        let ranges = [
            made(1, 5_512),
            made(1, 44_100),
            made(2, 5_512),
            made(2, 44_100),
            made(6, 44_100),
        ];
        let made = config(ranges.into_iter(), WANTED).unwrap();
        assert_eq!((made.sample_rate, made.channels), (44_100, 2));
    }

    #[test]
    fn a_stream_takes_the_nearest_the_device_has() {
        let ranges = [range(SampleFormat::F32, (48_000, 48_000), (128, 1_024))];
        let made = config(ranges.into_iter(), WANTED).unwrap();
        assert_eq!(made.sample_rate, 48_000);
        assert_eq!(made.buffer_size, BufferSize::Fixed(1_024));
    }

    #[test]
    fn a_device_without_float_sound_is_a_problem() {
        let ranges = [range(SampleFormat::I16, (8_000, 96_000), (1, 10_000))];
        assert!(config(ranges.into_iter(), WANTED).is_err());
    }
}
