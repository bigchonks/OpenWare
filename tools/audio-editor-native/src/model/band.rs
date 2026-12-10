//! The selected frequencies of a spectral selection: a band from a low to a high edge in Hz,
//! either of which may be left unset (audio.spectral-selection).

use crate::shared::json::Json;

/// The highest frequency an edge of the band may be set to, in Hz.
pub const HIGHEST_FREQUENCY: f64 = 100_000.0;

/// The selected frequencies: no edge, one or both.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Band {
    /// The lowest selected frequency in Hz.
    pub low: Option<f64>,
    /// The highest selected frequency in Hz.
    pub high: Option<f64>,
}

impl Band {
    /// The band `octaves` wide whose geometric middle is `center` Hz.
    pub fn around(center: f64, octaves: f64) -> Band {
        let half = 2f64.powf(octaves / 2.0);
        Band {
            low: Some(center / half),
            high: Some(center * half),
        }
    }

    /// Whether no frequencies are selected.
    pub fn is_empty(&self) -> bool {
        self.low.is_none() && self.high.is_none()
    }

    /// The geometric middle of the edges, while both are set.
    pub fn center(&self) -> Option<f64> {
        Some((self.low? * self.high?).sqrt())
    }

    /// How many octaves the band spans, while both edges are set.
    pub fn octaves(&self) -> Option<f64> {
        Some((self.high? / self.low?).log2())
    }

    /// Whether the band can be selected: each edge set lies above 0 Hz and up to the highest
    /// frequency, and the low edge below the high one.
    pub fn fits(&self) -> bool {
        let edges = [self.low, self.high].into_iter().flatten();
        let within = |hz: f64| hz > 0.0 && hz <= HIGHEST_FREQUENCY;
        let ordered = match (self.low, self.high) {
            (Some(low), Some(high)) => low < high,
            _ => true,
        };
        edges.into_iter().all(within) && ordered
    }

    /// The edges as the session's state gives them: a number of Hz, or null where unset.
    pub fn members(&self) -> [(&'static str, Json); 2] {
        let edge = |edge: Option<f64>| edge.map_or(Json::Null, Json::Number);
        [("low", edge(self.low)), ("high", edge(self.high))]
    }
}
