//! How each track sounds in the mix: its gain and pan, and whether it is muted or soloed.

use crate::model::effect::{Effect, Effects};
use crate::model::{process::Audio, process::selected_audio, project::Track};
use crate::shared::json::Json::{self, Bool, Number};

/// A track's Gain and Pan sliders and its Mute and Solo buttons.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Mix {
    /// The gain in dB, from -36 to 36.
    pub gain: f64,
    /// The pan in percent, from -100 (left) to 100 (right), 0 for the centre.
    pub pan: f64,
    pub mute: bool,
    pub solo: bool,
}

impl Mix {
    /// What the track's samples are scaled by in the output channel `channel` of `count`: the
    /// gain, and in stereo the pan, which keeps the far side at full level and lowers the near
    /// side in proportion.
    pub fn factor(&self, channel: usize, count: usize) -> f32 {
        let away = match channel {
            0 => self.pan.max(0.0),
            _ => (-self.pan).max(0.0),
        };
        let side = if count == 2 { 1.0 - away / 100.0 } else { 1.0 };
        (10f64.powf(self.gain / 20.0) * side) as f32
    }

    /// The mix as the state and the project file give it, by the names of its controls.
    pub fn members(&self) -> [(&'static str, Json); 4] {
        let numbers = [("gain", self.gain), ("pan", self.pan)];
        let [gain, pan] = numbers.map(|(name, value)| (name, Number(value)));
        [
            gain,
            pan,
            ("mute", Bool(self.mute)),
            ("solo", Bool(self.solo)),
        ]
    }

    /// The mix whose members `json` holds, as `members` gives them; one left out is as by default.
    pub fn read(json: &Json) -> Mix {
        let number = |name| json.get(name).and_then(Json::as_f64).unwrap_or(0.0);
        let on = |name| json.get(name) == Some(&Bool(true));
        let (gain, pan) = (number("gain"), number("pan"));
        let (mute, solo) = (on("mute"), on("solo"));
        Mix {
            gain,
            pan,
            mute,
            solo,
        }
    }

    /// Whether the track needs two output channels: it is panned off the centre.
    pub fn panned(&self) -> bool {
        self.pan != 0.0
    }
}

/// Whether playback and export hear a track of `tracks`: while any of them is soloed only the
/// soloed ones, else those not muted.
pub fn audible(tracks: &[Track]) -> impl Fn(&&Track) -> bool + use<> {
    let soloing = tracks.iter().any(|track| track.mix.solo);
    move |track| match soloing {
        true => track.mix.solo,
        false => !track.mix.mute,
    }
}

/// A track's realtime effects, top to bottom, heard but never applied; `off` bypasses all.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Realtime {
    pub effects: Vec<Live>,
    pub off: bool,
}

/// A realtime stack effect with its settings, bypassed unless enabled.
#[derive(Clone, Debug, PartialEq)]
pub struct Live {
    pub effect: &'static Effect,
    pub settings: Json,
    pub enabled: bool,
}

impl Realtime {
    /// `audio` (a track's, at `rate` Hz) through each enabled effect in turn.
    pub fn heard(&self, audio: Audio, rate: u32) -> Audio {
        let running = self.effects.iter().filter(|live| live.enabled && !self.off);
        running.fold(audio, |audio, live| {
            let mut track = Track::new("", rate, audio);
            let span = (0.0, track.end());
            let learned = &Effects::default();
            let process = live.effect.process;
            let end = process.run(&mut track, span, &live.settings, learned);
            selected_audio(&track, (0.0, end))
        })
    }

    /// The stack as the state gives it.
    pub fn members(&self) -> [(&'static str, Json); 2] {
        let live = |live: &Live| {
            let name = ("name", live.effect.name.into());
            let settings = ("settings", live.effect.kept(&live.settings));
            Json::object([name, ("enabled", Bool(live.enabled)), settings])
        };
        let effects = self.effects.iter().map(live).collect();
        let enabled = ("realtimeEnabled", Bool(!self.off));
        [("realtimeEffects", effects), enabled]
    }
}
