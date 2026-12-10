//! How a track stores its samples, as the Track menu's Format items choose it.

/// A way of storing samples.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SampleFormat {
    /// The name its Format item shows, such as 16-bit PCM.
    pub name: &'static str,
    /// The id track.format and the state give it, such as pcm16.
    pub id: &'static str,
    /// How many steps a sample has on each side of zero, 32768 for 16 bits; 0 for floats, which
    /// keep every value.
    steps: f32,
}

const fn format(name: &'static str, id: &'static str, steps: f32) -> SampleFormat {
    SampleFormat { name, id, steps }
}

/// The Track menu's Format items, in order.
pub const FORMATS: [SampleFormat; 3] = [
    format("16-bit PCM", "pcm16", 32768.0),
    format("24-bit PCM", "pcm24", 8_388_608.0),
    format("32-bit float", "float32", 0.0),
];

/// 32-bit float, the format of new tracks.
pub const FLOAT32: SampleFormat = FORMATS[2];

impl SampleFormat {
    /// The format whose id is `id`, if there is one.
    pub fn find(id: &str) -> Option<SampleFormat> {
        FORMATS.into_iter().find(|format| format.id == id)
    }

    /// How many bits a sample takes, for the formats that store whole numbers.
    pub fn bits(&self) -> Option<u16> {
        (self.steps > 0.0).then(|| self.steps.log2() as u16 + 1)
    }

    /// `sample` as this format stores it: on its nearest step, within full scale.
    pub fn store(&self, sample: f32) -> f32 {
        if self.steps == 0.0 {
            return sample;
        }
        let step = (sample * self.steps).round();
        step.clamp(-self.steps, self.steps - 1.0) / self.steps
    }
}
