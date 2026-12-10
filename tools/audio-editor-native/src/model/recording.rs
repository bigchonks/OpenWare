//! Recording: the take under way, which becomes a clip on its track when recording stops, and the
//! new tracks recording and Tracks > Add New make.

use crate::model::preferences::DETECT_DROPOUTS;
use crate::model::project::{Clip, Project, Scale, Track};
use crate::model::transport::State;
use crate::model::{devices::Devices, meters::peak};
use crate::model::{sample_format::SampleFormat, scale::KINDS};
use crate::shared::{dither::dithered, resample::resample};

/// What a recording takes in: its rate in Hz and its samples, one list per channel.
pub type Input = (u32, Vec<Vec<f32>>);

/// A recording under way.
#[derive(Clone, Debug, PartialEq)]
pub struct Take {
    /// The index of the track the recording goes onto.
    pub track: usize,
    /// Where the recording starts on the timeline, in seconds.
    pub start: f64,
    /// The rate of what is taken in, in Hz.
    pub rate: u32,
    /// What has been taken in so far, one list per channel of the track.
    pub channels: Vec<Vec<f32>>,
    /// What Test Input plays in a loop, which the take reads as time passes; None while the
    /// recording device of the system feeds the take.
    pub looped: Option<Vec<Vec<f32>>>,
    /// How many frames of Test Input the take has read, kept or left out.
    read: usize,
    /// While sound activated recording is on, the level below which input is left out, as a
    /// fraction of full scale.
    pub activation: Option<f32>,
    /// The spans of input the device dropped, in seconds on the timeline, which become labels;
    /// None while Detect dropouts is off.
    pub dropouts: Option<Vec<(f64, f64)>>,
    /// While the recording punches in, as Punch and Roll Record does, how long the crossfade at
    /// its start lasts, in seconds; it then replaces all its track holds after its start.
    pub crossfade: Option<f64>,
}

impl Take {
    /// Whether the recording device feeds the take with the play head at `position`: while Test
    /// Input does not, once the pre-roll before punching in is over.
    pub fn hears_device(&self, position: f64) -> bool {
        self.looped.is_none() && position >= self.start
    }

    /// Hears what Test Input played up to `until` on the timeline, its channels repeated to fill
    /// the take's, at `volume`.
    fn take_looped(&mut self, until: f64, volume: f32) {
        let Some(looped) = self.looped.as_ref().filter(|looped| !looped.is_empty()) else {
            return;
        };
        let length = looped[0].len().max(1);
        let wanted = ((until - self.start) * f64::from(self.rate))
            .round()
            .max(0.0) as usize;
        let frames = self.read.min(wanted)..wanted;
        let channel = |index: usize| {
            let source = &looped[index % looped.len()];
            let sample = |frame: usize| source.get(frame % length).map_or(0.0, |s| s * volume);
            frames.clone().map(sample).collect()
        };
        let played: Vec<Vec<f32>> = (0..self.channels.len()).map(channel).collect();
        self.read = wanted;
        self.hear(&played);
    }

    /// Adds `heard` as add does, unless sound activated recording pauses for it because all of it
    /// is quieter than the Sound activation level.
    pub fn hear(&mut self, heard: &[Vec<f32>]) {
        let loudest = heard
            .iter()
            .map(|samples| peak(samples))
            .fold(0.0, f32::max);
        if self.activation.is_some_and(|level| loudest < level) {
            return;
        }
        self.add(heard);
    }

    /// Marks the input the device dropped while Detect dropouts is on: each of `dropped` is where
    /// it was, in frames after what the take holds, and how many frames it was.
    pub fn mark_dropouts(&mut self, dropped: &[(usize, usize)]) {
        let held = self.channels.first().map_or(0, Vec::len);
        let (start, rate) = (self.start, f64::from(self.rate));
        let span = |(at, frames): &(usize, usize)| {
            let from = start + (held + at) as f64 / rate;
            (from, from + *frames as f64 / rate)
        };
        if let Some(dropouts) = self.dropouts.as_mut() {
            dropouts.extend(dropped.iter().map(span));
        }
    }

    /// Adds `heard`, one list per channel, its channels repeated to fill the take's.
    pub fn add(&mut self, heard: &[Vec<f32>]) {
        if heard.is_empty() {
            return;
        }
        for (index, samples) in self.channels.iter_mut().enumerate() {
            samples.extend_from_slice(&heard[index % heard.len()]);
        }
    }
}

impl Project {
    /// Refuses to start recording while playing or recording, or without a recording device.
    pub fn can_record(&self, devices: &Devices) -> Result<(), String> {
        if self.transport.playing() {
            return Err("Recording cannot start while playing or recording.".to_string());
        }
        if devices.recording.is_none() {
            return Err("There is no recording device to record from.".to_string());
        }
        Ok(())
    }

    /// Adds an empty track of `channels` channels at the end, named after the Default audio track
    /// name of Preferences and the first number no track's name has, such as Audio 1, and selects
    /// it alone; its index. It takes the default sample format and waveform scale.
    pub fn add_new_track(&mut self, channels: usize) -> usize {
        let name = self.preferences.text("defaultAudioTrackName");
        let name = self.numbered_name(name);
        self.add_named_track(&name, channels)
    }

    /// Adds an empty track named `name` of `channels` channels at the end and selects it alone,
    /// as add_new_track does; its index.
    pub fn add_named_track(&mut self, name: &str, channels: usize) -> usize {
        let mut track = Track::empty(name, self.rate, channels);
        let format = self.preferences.text("defaultSampleFormat");
        track.format = SampleFormat::find(format).unwrap_or(track.format);
        track.scale = self.default_scale();
        self.add_alone(track)
    }

    /// A new track's vertical scale: the Default waveform scale of Preferences.
    pub fn default_scale(&self) -> Scale {
        let chosen = self.preferences.text("defaultWaveformScale");
        let kind = KINDS.iter().find(|(kind, _)| *kind == chosen);
        Scale::full(kind.map_or(KINDS[0].0, |(kind, _)| kind))
    }

    /// `base` and the first number no track's name has after it, such as Audio 1.
    pub fn numbered_name(&self, base: &str) -> String {
        let numbered = |number: usize| format!("{base} {number}");
        let taken = |name: &String| self.tracks.iter().any(|track| track.name == *name);
        (1..)
            .map(numbered)
            .find(|name| !taken(name))
            .unwrap_or_default()
    }

    /// Adds `track` at the end and selects it alone, with the keyboard focus; its index.
    pub fn add_alone(&mut self, mut track: Track) -> usize {
        self.tracks
            .iter_mut()
            .for_each(|each| each.selected = false);
        track.selected = true;
        let index = self.tracks.len();
        (self.selection.anchor, self.focus) = (Some(index), Some(index));
        self.add_track(track);
        index
    }

    /// Starts recording onto the track at `track` from `start`, taking in `input` in a loop as
    /// time passes, or what the recording device sends while it is None. The transport sends the
    /// tracks the Recording page of Preferences says, at the speed they were recorded at.
    pub fn record(&mut self, track: usize, start: f64, input: Option<Input>) {
        let Some(target) = self.tracks.get(track) else {
            return;
        };
        let rate = input.as_ref().map_or(target.rate, |(rate, _)| *rate);
        self.recording = Some(Take {
            track,
            start,
            rate,
            channels: vec![Vec::new(); target.channels],
            looped: input.map(|(_, channels)| channels),
            read: 0,
            activation: self.activation_level(),
            dropouts: self.preferences.checked(DETECT_DROPOUTS).then(Vec::new),
            crossfade: None,
        });
        let (sends, end) = (self.recording_sends(track), self.end());
        let transport = &mut self.transport;
        (transport.state, transport.position) = (State::Recording, start);
        (transport.sent, transport.sends) = ((start, start), sends);
        (transport.end, transport.rate) = (end, 1.0);
    }

    /// Moves the play head on by `seconds` of real time, as the transport does; a recording that
    /// Test Input feeds takes in what it played meanwhile.
    /// The view follows, unless Auto-scroll if head unpinned is off while the play head is not
    /// pinned; meters read what played, and a timer recording advances.
    pub fn advance(&mut self, seconds: f64) {
        let seconds = self.count_down(seconds);
        let before = self.transport.position;
        self.transport.advance(seconds);
        let (state, position) = (self.transport.state, self.transport.position);
        let continuous = self.transport.continuous;
        let scrolls = continuous || self.preferences.checked("autoScrollIfHeadUnpinned");
        if position != before && scrolls {
            self.view.follow((before, position), continuous);
        }
        let (take, volume) = (self.recording.as_mut(), self.transport.meters.volumes[1]);
        if let Some(take) = take.filter(|_| state == State::Recording) {
            take.take_looped(position, volume);
        }
        self.read_meters(seconds);
        self.end_timer();
    }

    /// Stops playing or recording. What a recording took in becomes a clip on its track named
    /// after it, in place of the audio it covers or, after punching in, all that follows its
    /// start, as one step of the history. A track that stores
    /// whole numbers takes it with the Real-time dither of Preferences, and labels mark the input
    /// the device dropped.
    pub fn stop(&mut self) {
        self.transport.state = State::Stopped;
        let Some(take) = self.recording.take() else {
            return;
        };
        let dropouts = take.dropouts.clone().unwrap_or_default();
        let Some(track) = self.tracks.get_mut(take.track) else {
            return;
        };
        let ratio = f64::from(track.rate) / f64::from(take.rate);
        let channels = match take.rate == track.rate {
            true => take.channels,
            false => resample(&take.channels, ratio),
        };
        let dither = self.preferences.text("realTimeDither");
        let channels = dithered(&channels, track.format.bits(), dither);
        let (name, start) = (track.name.clone(), take.start);
        let clip = Clip::new(name, start, channels);
        if clip.frames() > 0 {
            track.take_in(clip, take.crossfade);
        }
        let description = format!("Recorded audio onto {}", track.name);
        self.mark_dropouts(&dropouts);
        self.push_step("Record", description);
        self.keep_timed();
    }
}
