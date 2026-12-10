//! The transport: whether the project is playing, and where the play head is.

use crate::model::{meters::Meters, meters::peak, project::Project};
use crate::shared::{json::Json, mix};

/// What the transport is doing.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum State {
    #[default]
    Stopped,
    Playing,
    Paused,
    Recording,
}

impl State {
    /// The state as AudioState names it, and as the status bar reads it.
    pub fn names(self) -> (&'static str, &'static str) {
        match self {
            State::Stopped => ("stopped", "Stopped."),
            State::Playing => ("playing", "Playing."),
            State::Paused => ("paused", "Paused."),
            State::Recording => ("recording", "Recording."),
        }
    }
}

/// Which tracks playback sends to the playback device.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum Sends {
    /// Every heard track, as playback does.
    #[default]
    Every,
    /// The heard tracks but the one at this index, as a recording onto it does while Hear other
    /// tracks while recording is on.
    AllBut(usize),
    /// Only the track at this index, as a recording onto it does while only Audible input
    /// monitoring is on.
    Only(usize),
    /// None, as a recording does while both are off.
    Nothing,
}

impl Sends {
    /// Whether the track at `index` is among those sent.
    pub fn includes(self, index: usize) -> bool {
        match self {
            Sends::Every => true,
            Sends::AllBut(unsent) => index != unsent,
            Sends::Only(sent) => index == sent,
            Sends::Nothing => false,
        }
    }
}

/// Playback: what it is doing, where the play head is, and where playback stops.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Transport {
    pub state: State,
    /// The play head's time while playing or paused.
    pub position: f64,
    /// The time playback stops at.
    pub end: f64,
    /// How fast the play head moves, as a multiple of real time: 1 unless playing at speed.
    pub rate: f64,
    /// The Play-at-Speed toolbar's Playback speed, from 0.01 to 3.
    pub speed: f64,
    /// The time the last playback started at and the time it played to, which the playback device
    /// was sent.
    pub sent: (f64, f64),
    /// The tracks the last playback or recording sent to the playback device.
    pub sends: Sends,
    /// Span the play head covered in the last advance.
    pub waited: (f64, f64),
    /// True while looping is on, so that playback repeats the loop region.
    pub looping: bool,
    /// The loop region's start and end, once one is set.
    pub loop_region: Option<(f64, f64)>,
    /// True while the playback under way repeats the loop region.
    pub repeats: bool,
    /// Continuous scrolling: play head stays mid-view.
    pub continuous: bool,
    /// Span playback skips (Play Cut Preview).
    pub skip: Option<(f64, f64)>,
    /// Playback and Recording meters with volumes.
    pub meters: Meters,
}

impl Default for Transport {
    fn default() -> Transport {
        let (state, position, end) = (State::Stopped, 0.0, 0.0);
        let (rate, speed) = (1.0, 1.0);
        Transport {
            state,
            position,
            end,
            rate,
            speed,
            sent: (0.0, 0.0),
            sends: Sends::Every,
            waited: (0.0, 0.0),
            looping: false,
            loop_region: None,
            repeats: false,
            continuous: false,
            skip: None,
            meters: Meters::default(),
        }
    }
}

impl Transport {
    /// What Audio position reads: the play head's time, or the cursor's at `cursor` while stopped.
    pub fn position(&self, cursor: f64) -> f64 {
        match self.state {
            State::Stopped => cursor,
            _ => self.position,
        }
    }

    /// True while playing, recording or paused.
    pub fn playing(&self) -> bool {
        self.state != State::Stopped
    }

    /// Moves the play head on by `seconds` of real time while playing or recording; at the end of
    /// what plays, playback goes back to its start while it repeats the loop region with looping
    /// on, and otherwise stops. A recording sends the time it covers.
    pub fn advance(&mut self, seconds: f64) {
        self.waited = (self.position, self.position);
        if self.state == State::Recording {
            self.position += seconds;
            self.waited.1 = self.position;
            self.sent.1 = self.position;
        }
        if self.state != State::Playing {
            return;
        }
        let reached = self.leaped(self.position + seconds * self.rate);
        // Scrubbing back stops at 0.
        if reached < 0.0 {
            (self.state, self.position) = (State::Stopped, 0.0);
            return;
        }
        self.waited.1 = reached.min(self.end);
        self.sent.1 = self.sent.1.max(self.waited.1);
        let start = self.sent.0;
        self.position = match reached < self.end {
            true => reached,
            false if self.repeats && self.looping => start + (reached - start) % (self.end - start),
            false => {
                self.state = State::Stopped;
                self.end
            }
        };
    }

    /// `reached`, past the skipped span if it enters it.
    fn leaped(&self, reached: f64) -> f64 {
        match self.skip {
            Some((from, to)) if self.position <= from && reached >= from => reached + to - from,
            _ => reached,
        }
    }
}

impl Project {
    /// Per-channel dBFS peaks, left first, sent to the device in the last advance; none if silent.
    pub fn output(&self) -> Json {
        let peaks = self.sent_peaks();
        let sounded = peaks.iter().any(|peak| *peak > 0.0);
        let level = |peak: &f32| Json::Number(20.0 * f64::from(*peak).log10());
        peaks.iter().filter(|_| sounded).map(level).collect()
    }

    /// Per-channel peaks sent in the last advance, left first, at the Playback volume.
    pub fn sent_peaks(&self) -> Vec<f32> {
        let sent = mix::played(self, self.transport.waited, self.rate);
        let volume = self.transport.meters.volumes[0];
        sent.iter().map(|samples| peak(samples) * volume).collect()
    }

    /// Plays the loop region over and over while looping is on, and otherwise as play_once does,
    /// with the play head moving at `rate` times real time; while playing, recording or paused,
    /// stops.
    pub fn play(&mut self, rate: f64) {
        let transport = self.transport;
        let region = transport.loop_region.filter(|(start, end)| end > start);
        self.start_playing(rate, region.filter(|_| transport.looping));
    }

    /// Plays the selected time, or from the cursor to the project's end when only the cursor is
    /// set, once even while looping is on, as play does; while playing or paused, stops.
    pub fn play_once(&mut self, rate: f64) {
        self.start_playing(rate, None);
    }

    /// Plays `looped` over and over, or else the selected time or from the cursor to the end.
    fn start_playing(&mut self, rate: f64, looped: Option<(f64, f64)>) {
        if self.transport.state != State::Stopped {
            self.stop();
            return;
        }
        let (start, end) = (self.selection.start, self.selection.end);
        let end = if end > start { end } else { self.end() };
        let (start, end) = looped.unwrap_or((start, end));
        if start < end {
            self.play_span((start, end), rate, looped.is_some());
        }
    }

    /// Plays `start` to `end` at `rate`, looping when `repeats`.
    pub fn play_span(&mut self, (start, end): (f64, f64), rate: f64, repeats: bool) {
        let transport = &mut self.transport;
        (transport.state, transport.position) = (State::Playing, start);
        (transport.end, transport.rate) = (end, rate);
        (transport.sent, transport.repeats) = ((start, start), repeats);
        transport.sends = Sends::Every;
        transport.skip = None;
    }
}
