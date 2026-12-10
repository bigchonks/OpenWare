//! Snap grid (audio.snapping), tempo and meter (audio.beats).

use Spacing::{Bar, Note, Samples, Seconds};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Spacing {
    Seconds(f64),
    Samples,
    Bar,
    /// Note value, 4 = quarter.
    Note(f64),
}

pub const SNAP_TO: [(&str, Spacing); 24] = [
    ("Seconds", Seconds(1.0)),
    ("Deciseconds", Seconds(0.1)),
    ("Centiseconds", Seconds(0.01)),
    ("Milliseconds", Seconds(0.001)),
    ("Samples", Samples),
    ("film frames (24 fps)", Seconds(1.0 / 24.0)),
    ("NTSC frames", Seconds(1001.0 / 30000.0)),
    ("PAL frames (25 fps)", Seconds(1.0 / 25.0)),
    ("CDDA frames (75 fps)", Seconds(1.0 / 75.0)),
    ("Bar", Bar),
    ("1/2", Note(2.0)),
    ("1/4", Note(4.0)),
    ("1/8", Note(8.0)),
    ("1/16", Note(16.0)),
    ("1/32", Note(32.0)),
    ("1/64", Note(64.0)),
    ("1/128", Note(128.0)),
    ("1/3", Note(3.0)),
    ("1/6", Note(6.0)),
    ("1/12", Note(12.0)),
    ("1/24", Note(24.0)),
    ("1/48", Note(48.0)),
    ("1/96", Note(96.0)),
    ("1/192", Note(192.0)),
];

/// Time signature lower numbers.
pub const BEAT_NOTES: [u32; 6] = [2, 4, 8, 16, 32, 64];

/// Snapping and Timeline settings.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Grid {
    /// "off", "nearest" or "prior".
    pub snap: &'static str,
    /// Index in SNAP_TO.
    pub to: usize,
    /// "seconds" or "beats".
    pub timeline: &'static str,
    /// Beats per minute.
    pub tempo: f64,
    /// Time signature.
    pub upper: u32,
    pub lower: u32,
}

impl Default for Grid {
    /// Snap to is 1/8 (index 12).
    fn default() -> Self {
        Grid {
            snap: "off",
            to: 12,
            timeline: "seconds",
            tempo: 120.0,
            upper: 4,
            lower: 4,
        }
    }
}

impl Grid {
    /// Lowercase Snap to option.
    pub fn snap_to(&self) -> String {
        SNAP_TO[self.to].0.to_lowercase()
    }

    /// Beat length, s.
    pub fn beat(&self) -> f64 {
        60.0 / self.tempo
    }

    /// Bar length, s.
    pub fn bar(&self) -> f64 {
        self.beat() * f64::from(self.upper)
    }

    /// Seconds between grid lines.
    pub fn spacing(&self, rate: u32) -> f64 {
        match SNAP_TO[self.to].1 {
            Seconds(seconds) => seconds,
            Samples => 1.0 / f64::from(rate),
            Bar => self.bar(),
            Note(share) => self.beat() * f64::from(self.lower) / share,
        }
    }

    /// `time` snapped per `snap`.
    pub fn snapped(&self, time: f64, rate: u32) -> f64 {
        let spacing = self.spacing(rate);
        let lines = time / spacing;
        // A rounding error short of a line counts as on it.
        let lines = match self.snap {
            "nearest" => lines.round(),
            "prior" => (lines + 1e-9).floor(),
            _ => return time,
        };
        lines * spacing
    }

    /// Beat ticks (bars if < `least` s apart) in `start..end`, as 2 or 2.3.
    pub fn beat_ticks(&self, (start, end): (f64, f64), least: f64) -> Vec<(f64, String)> {
        let (beat, upper) = (self.beat(), u64::from(self.upper));
        let every = if beat >= least { 1 } else { upper };
        let first = (start / beat).ceil().max(0.0) as u64;
        let beats = (first..).take(500).map(|i| (i, i as f64 * beat));
        let beats = beats.take_while(|(_, time)| *time <= end);
        let ticks = beats.filter(|(index, _)| index % every == 0);
        let label = |(index, time): (u64, f64)| match index % upper {
            0 => (time, format!("{}", index / upper + 1)),
            part => (time, format!("{}.{}", index / upper + 1, part + 1)),
        };
        ticks.map(label).collect()
    }
}
