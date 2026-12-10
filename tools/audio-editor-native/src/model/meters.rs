//! Playback and Recording meter readings (audio.meters), monitoring and volumes.

use crate::model::{devices::Devices, project::Project, scale::FULL_SCALE, transport::State};
use crate::shared::json::Json;

/// Recording meter peak window, in seconds.
const RECENT: f64 = 0.1;

/// The meters beside the transport.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Meters {
    /// Playback meter clip indicator.
    pub clipped: bool,
    /// Seconds monitored, while monitoring.
    pub monitoring: Option<f64>,
    /// System recording device's last peaks, left first.
    pub heard: [f32; 2],
    /// Playback and Recording volumes, 0 to 1.
    pub volumes: [f32; 2],
}

impl Default for Meters {
    /// Both volumes at 100 %.
    fn default() -> Meters {
        Meters {
            clipped: false,
            monitoring: None,
            heard: [0.0; 2],
            volumes: [1.0; 2],
        }
    }
}

impl Project {
    /// Advances monitoring by `seconds`; lights the clip indicator on clipping.
    pub fn read_meters(&mut self, seconds: f64) {
        let clipped = self.sent_peaks().iter().any(|peak| *peak >= FULL_SCALE);
        let meters = &mut self.transport.meters;
        meters.clipped |= clipped;
        meters.monitoring = meters.monitoring.map(|m| m + seconds);
    }

    /// The lowest level the meters show, in dB: the Meter dB range of Preferences.
    pub fn meter_floor(&self) -> f64 {
        self.preferences.number("meterDbRange")
    }

    /// Session-state meters, levels in dB.
    pub fn meters(&self, devices: &Devices) -> Json {
        let (meters, floor) = (self.transport.meters, self.meter_floor());
        let levels = |peaks: Vec<f32>| {
            peaks
                .into_iter()
                .map(|peak| Json::Number(level(peak, floor)))
        };
        Json::object([
            ("playback", levels(self.played_peaks()).collect()),
            ("clipped", Json::Bool(meters.clipped)),
            ("recording", levels(self.input_peaks(devices)).collect()),
            ("monitoring", Json::Bool(meters.monitoring.is_some())),
        ])
    }

    /// Playback meter peaks: the last sent while playing or recording.
    pub fn played_peaks(&self) -> Vec<f32> {
        match self.transport.state {
            State::Playing | State::Recording => self.sent_peaks(),
            _ => Vec::new(),
        }
    }

    /// Recording meter's recent peak per channel.
    pub fn input_peaks(&self, devices: &Devices) -> Vec<f32> {
        let (meters, take) = (self.transport.meters, self.recording.as_ref());
        if let Some(take) = take.filter(|_| self.transport.state == State::Recording) {
            let frames = (RECENT * f64::from(take.rate)) as usize;
            let recent =
                |samples: &Vec<f32>| peak(&samples[samples.len().saturating_sub(frames)..]);
            return take.channels.iter().map(recent).collect();
        }
        let Some(at) = meters.monitoring else {
            return Vec::new();
        };
        let input = |index: usize| match &devices.input {
            Some((rate, looped)) if !looped.is_empty() => {
                looped_peak(&looped[index % looped.len()], *rate, at) * meters.volumes[1]
            }
            _ => meters.heard[index.min(1)],
        };
        (0..devices.channels).map(input).collect()
    }
}

/// Peak of `samples`, 0 to 1.
pub fn peak(samples: &[f32]) -> f32 {
    samples.iter().fold(0.0, |peak, s| peak.max(s.abs()))
}

/// `peak` in dB, floored at `floor` dB.
pub fn level(peak: f32, floor: f64) -> f64 {
    (20.0 * f64::from(peak).log10()).max(floor)
}

/// Peak of looped `samples` in the RECENT seconds before `at`.
fn looped_peak(samples: &[f32], rate: u32, at: f64) -> f32 {
    let rate = f64::from(rate);
    let from = ((at - RECENT).max(0.0) * rate) as usize;
    let sample = |frame: usize| {
        samples
            .get(frame % samples.len().max(1))
            .map_or(0.0, |s| s.abs())
    };
    (from..(at * rate) as usize).map(sample).fold(0.0, f32::max)
}
