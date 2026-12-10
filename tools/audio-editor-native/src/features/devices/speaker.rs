//! Sending what plays to the chosen playback device, with the input audible input monitoring
//! sends on while recording.

use super::system::{playback_device, stream_config};
use crate::model::transport::{Sends, State};
use crate::model::{devices::Devices, project::Project};
use crate::shared::mix;
use cpal::traits::{DeviceTrait, StreamTrait};
use cpal::{OutputCallbackInfo, SampleFormat, Stream};
use std::collections::VecDeque;
use std::iter;
use std::sync::{Arc, Mutex, PoisonError};

/// The most input a stream holds back to add, in seconds: older input is dropped, as while the
/// stream is paused.
const LONGEST_MONITORED: f64 = 1.0;

/// The playback the device is sent: its stream, or None when the device could not be opened, the
/// start and end of the time it plays, whether it is paused, and the input it adds.
struct Playing {
    stream: Option<Stream>,
    /// Start, end and Playback volume.
    span: (f64, f64, f32),
    paused: bool,
    monitored: Monitored,
}

/// Input a stream adds to what it plays, as audible input monitoring sends it on: its samples at
/// the stream's rate in the stream's channels, interleaved, with that rate and those channels.
#[derive(Default)]
struct Monitored {
    samples: Arc<Mutex<VecDeque<f32>>>,
    rate: u32,
    channels: usize,
}

impl Monitored {
    /// Adds `heard`, input at `rate` Hz one list per channel, read at the stream's rate into its
    /// channels, holding LONGEST_MONITORED seconds at most.
    fn add(&self, heard: &[Vec<f32>], rate: u32) {
        let channels = self.channels.max(1);
        let step = f64::from(rate) / f64::from(self.rate.max(1));
        let length = heard.first().map_or(0, Vec::len);
        let frames = (length as f64 / step) as usize;
        let sample = |at: usize| {
            let (frame, channel) = (at / channels, at % channels);
            let source = heard.get(channel % heard.len().max(1));
            let index = (frame as f64 * step) as usize;
            let read = source.and_then(|samples| samples.get(index));
            read.copied().unwrap_or_default()
        };
        let mut samples = self.samples.lock().unwrap_or_else(PoisonError::into_inner);
        samples.extend((0..frames * channels).map(sample));
        let most = LONGEST_MONITORED * f64::from(self.rate) * channels as f64;
        let over = samples.len().saturating_sub(most as usize);
        samples.drain(..over);
    }
}

/// The stream that sends the playback to the playback device while the project plays.
#[derive(Default)]
pub struct Speaker {
    playing: Option<Playing>,
}

impl Speaker {
    /// Follows the transport: opens a stream on the chosen playback device when playback starts,
    /// pauses and resumes it with the transport, and closes it when playback stops; recording
    /// sends the tracks the Recording page of Preferences says.
    pub fn follow(&mut self, project: &Project, devices: &Devices) {
        let transport = &project.transport;
        let span = (transport.sent.0, transport.end, transport.meters.volumes[0]);
        let stopped = !sending(project);
        self.playing
            .take_if(|playing| stopped || playing.span != span);
        if stopped {
            return;
        }
        let playing = self.playing.get_or_insert_with(|| {
            let (stream, monitored) = open(project, devices).unzip();
            let monitored = monitored.unwrap_or_default();
            Playing {
                stream,
                span,
                paused: false,
                monitored,
            }
        });
        let paused = transport.state == State::Paused;
        if let Some(stream) = playing.stream.as_ref().filter(|_| paused != playing.paused) {
            let _ = if paused {
                stream.pause()
            } else {
                stream.play()
            };
            playing.paused = paused;
        }
    }

    /// Sends `heard`, input at `rate` Hz one list per channel, on to the playing stream, as
    /// audible input monitoring does.
    pub fn monitor(&self, heard: &[Vec<f32>], rate: u32) {
        if let Some(playing) = &self.playing {
            playing.monitored.add(heard, rate);
        }
    }
}

/// Whether the transport feeds the device: playing forward, or recording while it sends tracks
/// or plays the pre-roll of punching in.
fn sending(project: &Project) -> bool {
    let transport = &project.transport;
    let sends = transport.sends != Sends::Nothing || project.pre_roll().is_some();
    transport.state != State::Stopped && sends && transport.rate > 0.0
}

/// A playing stream on the chosen playback device of the heard tracks' mix from the play head to
/// where playback stops, at the speed it plays at, with the Buffer length of Preferences, and the
/// input it adds to that mix; None when the device cannot play it.
fn open(project: &Project, devices: &Devices) -> Option<(Stream, Monitored)> {
    let device = playback_device(devices.playback.as_deref()?)?;
    let mut ranges = device.supported_output_configs().ok()?;
    let range = ranges.find(|range| range.sample_format() == SampleFormat::F32)?;
    let buffer = project.preferences.number("bufferLength");
    let config = stream_config(range, project.rate, buffer);
    let (rate, channels) = (config.sample_rate, usize::from(config.channels));
    let samples = interleaved(project, rate, channels);
    // Playback that repeats the loop region sends it over and over.
    let rounds = if project.transport.repeats {
        usize::MAX
    } else {
        1
    };
    let mut next = iter::repeat_n(samples, rounds).flatten();
    let monitored = Monitored {
        samples: Arc::default(),
        rate,
        channels,
    };
    let added = Arc::clone(&monitored.samples);
    let send = move |data: &mut [f32], _: &OutputCallbackInfo| {
        let mut added = added.lock().unwrap_or_else(PoisonError::into_inner);
        data.fill_with(|| next.next().unwrap_or(0.0) + added.pop_front().unwrap_or(0.0));
    };
    let failed = |error| eprintln!("Playback stopped: {error}");
    let stream = device
        .build_output_stream(config, send, failed, None)
        .ok()?;
    stream.play().ok()?;
    Some((stream, monitored))
}

/// The mix of what plays at `rate` Hz, its left and right channels interleaved into `channels`:
/// the rest are silent, and one channel has their average.
/// At the Playback volume.
fn interleaved(project: &Project, rate: u32, channels: usize) -> Vec<f32> {
    let transport = &project.transport;
    let mut audio = mix::played(project, (transport.position, transport.end), rate);
    let volume = transport.meters.volumes[0];
    audio
        .iter_mut()
        .flatten()
        .for_each(|sample| *sample *= volume);
    let [left, right] = [&audio[0], &audio[1]];
    let frame = |(left, right): (&f32, &f32)| {
        let mut frame = vec![0.0; channels];
        match channels {
            1 => frame[0] = (left + right) / 2.0,
            _ => frame[..2].copy_from_slice(&[*left, *right]),
        }
        frame
    };
    left.iter().zip(right).flat_map(frame).collect()
}
