//! The view of the timeline the track area shows.

use crate::{model::settings, shared::json::Json};

/// View > Toolbars names (without Toolbar) and whether each shows on first use.
pub const TOOLBARS: [(&str, bool); 13] = [
    ("Transport", true),
    ("Tools", true),
    ("Edit", true),
    ("Cut/Copy/Paste", false),
    ("Audio Setup", true),
    ("Playback Meter", true),
    ("Recording Meter", true),
    ("Time Signature", true),
    ("Snapping", true),
    ("Time", true),
    ("Selection", true),
    ("Spectral Selection", false),
    ("Play-at-Speed", true),
];

/// The times at the left and right edges of the track area, and its width and height in pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct View {
    pub start: f64,
    pub end: f64,
    pub width: f64,
    pub height: f64,
    /// View > Show Clipping in Waveform.
    pub show_clipping: bool,
    /// View > Show RMS in Waveform.
    pub show_rms: bool,
    /// Tool: select, envelope, draw or multi.
    pub tool: &'static str,
    /// Transport > Scrubbing > Scrub Ruler.
    pub scrub_ruler: bool,
    /// Toolbars shown, a bit per TOOLBARS entry, kept between sessions.
    pub toolbars: u16,
    /// Track whose realtime effects the open side panel shows.
    pub effects_panel: Option<usize>,
}

impl Default for View {
    /// The first second of the timeline, with the track area 1000 by 480 pixels until the
    /// interface measures it.
    fn default() -> Self {
        View {
            start: 0.0,
            end: 1.0,
            width: 1000.0,
            height: 480.0,
            show_clipping: false,
            show_rms: false,
            tool: "select",
            scrub_ruler: false,
            toolbars: kept_toolbars(),
            effects_panel: None,
        }
    }
}

impl View {
    /// How far across the track area, in pixels, `time` lies.
    pub fn x(&self, time: f64) -> f64 {
        (time - self.start) / (self.end - self.start) * self.width
    }

    /// Shows `seconds` with `time` at `share` of the width, as near as time 0 allows.
    pub fn show(&mut self, seconds: f64, time: f64, share: f64) {
        let seconds = seconds.clamp(1e-6, 1e6);
        self.start = (time - share * seconds).max(0.0);
        self.end = self.start + seconds;
    }

    /// Keeps the play head in view: centred if `continuous`, else paging.
    pub fn follow(&mut self, (before, after): (f64, f64), continuous: bool) {
        let seconds = self.end - self.start;
        if continuous {
            self.show(seconds, after, 0.5);
        } else if before < self.end && after >= self.end {
            self.show(seconds, after, 0.0);
        }
    }

    /// The time `x` pixels across the track area.
    pub fn time(&self, x: f64) -> f64 {
        self.start + x / self.width * (self.end - self.start)
    }

    /// Whether toolbar `name` shows.
    pub fn shows(&self, name: &str) -> bool {
        self.toolbars & bits([name]) != 0
    }

    /// Names of the toolbars shown, in order.
    pub fn shown_toolbars(&self) -> Vec<&'static str> {
        let names = TOOLBARS.map(|(name, _)| name);
        names.into_iter().filter(|name| self.shows(name)).collect()
    }

    /// Shows `toolbars` (a bit each) and keeps them for later sessions.
    pub fn show_toolbars(&mut self, toolbars: u16) {
        self.toolbars = toolbars;
        let shown: Json = self.shown_toolbars().into_iter().collect();
        settings::save("toolbars", &shown.to_string());
    }
}

/// Toolbars shown on first use, a bit each.
pub fn first_use_toolbars() -> u16 {
    let shown = TOOLBARS.iter().filter(|(_, shown)| *shown);
    bits(shown.map(|(name, _)| *name))
}

/// Toolbars shown at the last session's end, else those of first use.
fn kept_toolbars() -> u16 {
    let kept = settings::load("toolbars").and_then(|text| Json::parse(&text).ok());
    kept.map_or_else(first_use_toolbars, |names| {
        bits(names.as_array().iter().filter_map(Json::as_str))
    })
}

/// Bits of the toolbars named `names`.
pub fn bits<'a>(names: impl IntoIterator<Item = &'a str>) -> u16 {
    let at = |name| TOOLBARS.iter().position(|(toolbar, _)| *toolbar == name);
    names.into_iter().filter_map(at).map(|at| 1 << at).sum()
}
