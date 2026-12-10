//! Track vertical scale.

/// track.scale-type name, menu item.
pub const KINDS: [(&str, &str); 3] = [
    ("linear-amp", "Linear (amp)"),
    ("logarithmic-db", "Logarithmic (dB)"),
    ("linear-db", "Linear (dB)"),
];

/// dB kinds' bottom.
const RANGE: f32 = -60.0;
/// One 16-bit step below 1.
pub const FULL_SCALE: f32 = 1.0 - 1.0 / 32768.0;

/// Range; dB for dB kinds.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Scale {
    pub kind: &'static str,
    pub bottom: f32,
    pub top: f32,
}

impl Default for Scale {
    fn default() -> Self {
        Scale::full(KINDS[0].0)
    }
}

impl Scale {
    /// -1..1 linear, else -60..0 dB.
    pub fn full(kind: &'static str) -> Scale {
        let (bottom, top) = if kind == KINDS[0].0 {
            (-1.0, 1.0)
        } else {
            (RANGE, 0.0)
        };
        Scale { kind, bottom, top }
    }

    fn linear(&self) -> bool {
        self.kind == KINDS[0].0
    }

    /// About the middle (linear) or 0 dB, clamped.
    pub fn zoomed(self, factor: f32) -> Scale {
        let (bottom, top) = if self.linear() {
            let half = ((self.top - self.bottom) / 2.0 * factor).clamp(1e-4, 1.0);
            let middle = ((self.bottom + self.top) / 2.0).clamp(half - 1.0, 1.0 - half);
            (middle - half, middle + half)
        } else {
            ((self.bottom * factor).clamp(RANGE, -0.1), self.top)
        };
        Scale {
            bottom,
            top,
            ..self
        }
    }

    /// Upper half if linear, else full.
    pub fn half_wave(self) -> Scale {
        match self.linear() {
            true => Scale {
                bottom: 0.0,
                ..self
            },
            false => Scale::full(self.kind),
        }
    }

    /// Draw position in -1..1; dB kinds centre silence.
    pub fn drawn(&self, value: f32) -> f32 {
        if self.linear() {
            return (value - self.bottom) / (self.top - self.bottom) * 2.0 - 1.0;
        }
        let level = |db: f32| match self.kind {
            "logarithmic-db" => db,
            _ => 10f32.powf(db / 20.0),
        };
        let size = level(20.0 * value.abs().max(1e-9).log10());
        let (low, high) = (level(self.bottom), level(self.top));
        value.signum() * ((size - low) / (high - low)).clamp(0.0, 1.0)
    }

    /// Bottom and top labels, 1 decimal.
    pub fn reads(&self) -> [String; 2] {
        [self.bottom, self.top].map(|end| format!("{end:.1}"))
    }
}
