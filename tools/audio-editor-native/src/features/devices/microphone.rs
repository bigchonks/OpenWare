//! Taking what the chosen recording device hears into the recording under way, with silence for
//! the input the device dropped while Detect dropouts is on.

use crate::model::preferences::DETECT_DROPOUTS;
use crate::model::recording::{Input, Take};
use crate::model::transport::State;
use crate::model::{devices::Devices, meters::peak, project::Project};
use openware_native::audio::{self, Format, Recording, Wanted};
use openware_native::clock::Duration;
use std::sync::{Arc, Mutex, PoisonError};

/// How much later than expected input may be captured, in seconds, before the input in between
/// counts as dropped; it also has to be later than the last piece of input lasted.
const DROPOUT_TOLERANCE: f64 = 0.05;

/// The longest stretch of input taken as dropped, in seconds: a longer gap between the device's
/// times of capture is a fault of those times.
const LONGEST_DROPOUT: f64 = 10.0;

/// What the stream heard since it was last read: its samples with their channels interleaved,
/// and the input the device dropped, each where it was among them in frames and how many frames
/// of silence fill it there.
#[derive(Default)]
struct Heard {
    samples: Vec<f32>,
    dropped: Vec<(usize, usize)>,
}

impl Heard {
    /// Fills `frames` frames of `channels` channels the device dropped with silence, noting where.
    fn fill_dropped(&mut self, frames: usize, channels: usize) {
        let held = self.samples.len();
        self.dropped.push((held / channels.max(1), frames));
        self.samples.resize(held + frames * channels, 0.0);
    }
}

/// A stream open on the recording device, its channels, what it heard since it was last read,
/// and how many of the frames it hears first are left out.
struct Hearing {
    _stream: Recording,
    channels: usize,
    heard: Arc<Mutex<Heard>>,
    skipped: usize,
}

impl Hearing {
    /// What the stream heard since last read, at `volume`, per channel, without the frames still
    /// to be left out; and where the device dropped input among it, in frames, and for how many.
    fn heard(&mut self, volume: f32) -> (Vec<Vec<f32>>, Vec<(usize, usize)>) {
        let mut heard = self.heard.lock().unwrap_or_else(PoisonError::into_inner);
        let channels = self.channels.max(1);
        let left_out = (self.skipped * channels).min(heard.samples.len());
        heard.samples.drain(..left_out);
        let left_out = left_out / channels;
        self.skipped -= left_out;
        let samples: Vec<f32> = heard
            .samples
            .drain(..)
            .map(|sample| sample * volume)
            .collect();
        let after = |(at, frames): (usize, usize)| Some((at.checked_sub(left_out)?, frames));
        let dropped = heard.dropped.drain(..).filter_map(after).collect();
        (deinterleaved(&samples, self.channels), dropped)
    }

    /// Lines what it hears up with what played, as Latency compensation of Preferences says, in
    /// `seconds`: a negative one leaves out that much of what is heard first, and a positive one
    /// starts `take` with that much silence.
    fn compensated(mut self, take: &mut Take, seconds: f64) -> Hearing {
        let frames = (seconds.abs() * f64::from(take.rate)) as usize;
        match seconds < 0.0 {
            true => self.skipped = frames,
            false => take.add(&[vec![0.0; frames]]),
        }
        self
    }
}

/// The stream that takes what the recording device hears into a recording Test Input does not
/// feed.
#[derive(Default)]
pub struct Microphone {
    /// The stream while recording: None until it opens, and Some(None) when the recording device
    /// could not be opened.
    hearing: Option<Option<Hearing>>,
    /// Likewise while the Recording meter monitors without recording.
    monitored: Option<Option<Hearing>>,
}

impl Microphone {
    /// Follows the recording: opens a stream on the chosen recording device when a recording
    /// starts that Test Input does not feed, or when the pre-roll of punching in ends, adds what
    /// it hears to the take while recording and drops it while paused, and closes the stream when
    /// recording stops.
    /// Input is at the Recording volume; the take marks the input the device dropped. Returns
    /// what it heard while recording and its rate when audible input monitoring sends it on.
    pub fn follow(&mut self, project: &mut Project, devices: &Devices) -> Option<Input> {
        let transport = &project.transport;
        let (recording, sends) = (transport.state == State::Recording, transport.sends);
        let position = transport.position;
        let volume = transport.meters.volumes[1];
        let preferences = &project.preferences;
        let buffer = preferences.number("bufferLength");
        let latency = preferences.number("latencyCompensation") / 1000.0;
        let detects = preferences.checked(DETECT_DROPOUTS);
        let take = project.recording.as_mut();
        let Some(take) = take.filter(|take| take.hears_device(position)) else {
            self.hearing = None;
            self.monitor(project, devices);
            return None;
        };
        self.monitored = None;
        let hearing = self.hearing.get_or_insert_with(|| {
            let opened = open(devices, &mut take.rate, buffer, detects);
            opened.map(|hearing| hearing.compensated(take, latency))
        });
        let (heard, dropped) = hearing.as_mut()?.heard(volume);
        if !recording {
            return None;
        }
        take.mark_dropouts(&dropped);
        take.hear(&heard);
        sends.includes(take.track).then_some((take.rate, heard))
    }

    /// While the Recording meter monitors, streams the input's peaks to it at the Recording volume.
    fn monitor(&mut self, project: &mut Project, devices: &Devices) {
        let meters = &mut project.transport.meters;
        if meters.monitoring.is_none() || devices.input.is_some() {
            self.monitored = None;
            return;
        }
        let (mut rate, buffer) = (project.rate, project.preferences.number("bufferLength"));
        let opened = self
            .monitored
            .get_or_insert_with(|| open(devices, &mut rate, buffer, false));
        let Some(hearing) = opened else {
            return;
        };
        let (heard, _) = hearing.heard(meters.volumes[1]);
        if !heard[0].is_empty() {
            meters.heard = [0, 1].map(|index| peak(&heard[index.min(heard.len() - 1)]));
        }
    }
}

/// A stream on the chosen recording device that keeps what it hears, setting `rate` to the rate
/// it hears at, near `rate` when it can, with a buffer `buffer` milliseconds long, filling the
/// input the device drops with silence while `detects` is true; None when the device cannot
/// record.
fn open(devices: &Devices, rate: &mut u32, buffer: f64, detects: bool) -> Option<Hearing> {
    let device = devices.recording.as_deref()?;
    let wanted = Wanted {
        rate: *rate,
        buffer,
    };
    let heard = Arc::new(Mutex::new(Heard::default()));
    let stream = audio::record(device, wanted, listener(Arc::clone(&heard), detects)).ok()?;
    let format = stream.format();
    *rate = format.rate;
    Some(Hearing {
        _stream: stream,
        channels: format.channels,
        heard,
        skipped: 0,
    })
}

/// What a recording stream does with each piece of input: keeps it in `kept`, after silence in
/// place of the input the device dropped before it while `detects` is true.
fn listener(
    kept: Arc<Mutex<Heard>>,
    detects: bool,
) -> impl FnMut(audio::Heard<'_>, Format) + Send + 'static {
    // When the next piece of input should be captured, and how long the last one lasted.
    let mut expected: Option<(Duration, Duration)> = None;
    move |piece, Format { rate, channels }| {
        let mut kept = kept.lock().unwrap_or_else(PoisonError::into_inner);
        let late = |(at, _): (Duration, Duration)| piece.at.saturating_sub(at);
        let lasted = expected.map_or(Duration::ZERO, |(_, lasted)| lasted);
        let dropped = expected.filter(|_| detects).map(late);
        let frames = dropped.map_or(0, |late| dropped_frames(late, lasted, rate));
        if frames > 0 {
            kept.fill_dropped(frames, channels);
        }
        kept.samples.extend_from_slice(piece.samples);
        let seconds = (piece.samples.len() / channels.max(1)) as f64 / f64::from(rate);
        let lasted = Duration::from_secs_f64(seconds);
        expected = piece.at.checked_add(lasted).map(|at| (at, lasted));
    }
}

/// How many frames at `rate` Hz the device dropped when a piece of input is captured `late`
/// after it was expected, the last piece having `lasted` that long: none unless it is later than
/// both DROPOUT_TOLERANCE and `lasted`, and none when it is later than LONGEST_DROPOUT.
fn dropped_frames(late: Duration, lasted: Duration, rate: u32) -> usize {
    let late = late.as_secs_f64();
    let least = DROPOUT_TOLERANCE.max(lasted.as_secs_f64());
    if late <= least || late > LONGEST_DROPOUT {
        return 0;
    }
    (late * f64::from(rate)).round() as usize
}

/// `samples` of `count` channels interleaved, as one list per channel.
fn deinterleaved(samples: &[f32], count: usize) -> Vec<Vec<f32>> {
    let count = count.max(1);
    let channel = |index: usize| samples.iter().skip(index).step_by(count).copied().collect();
    (0..count).map(channel).collect()
}
