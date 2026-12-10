//! Where audio crosses zero near a frame, which Select > At Zero Crossings moves the selection's
//! edges to.

use crate::model::project::Track;

/// The extra score, at the far end of the search, that makes the nearer of two equally quiet
/// samples win.
const DISTANCE_PENALTY: f32 = 0.1;

/// The frames of a track around the frame searched near, from frame `from`, each holding the
/// sample of every channel.
struct Window {
    from: usize,
    frames: Vec<Vec<f32>>,
}

impl Window {
    /// The frames of `track` from `from` to `to`, silent where no clip is.
    fn new(track: &Track, from: usize, to: usize) -> Window {
        let frames = (from..to).map(|at| samples_at(track, at)).collect();
        Window { from, frames }
    }

    /// The samples of frame `at`; none outside the window.
    fn frame(&self, at: usize) -> &[f32] {
        let inside = at.checked_sub(self.from);
        let frame = inside.and_then(|at| self.frames.get(at));
        frame.map_or(&[], Vec::as_slice)
    }

    /// True when some channel changes sign, or touches zero, between frame `at` and the next.
    fn crosses_after(&self, at: usize) -> bool {
        let mut pairs = self.frame(at).iter().zip(self.frame(at + 1));
        pairs.any(|(sample, next)| sample * next <= 0.0)
    }

    /// True when frame `at` lies on either side of a zero crossing.
    fn crosses_beside(&self, at: usize) -> bool {
        let before = at.checked_sub(1);
        self.crosses_after(at) || before.is_some_and(|before| self.crosses_after(before))
    }

    /// How loud frame `at` is: the size of its samples, summed over the channels.
    fn level(&self, at: usize) -> f32 {
        self.frame(at).iter().map(|sample| sample.abs()).sum()
    }
}

/// The sample of each channel of `track` at frame `at`, silent where no clip is.
fn samples_at(track: &Track, at: usize) -> Vec<f32> {
    let rate = track.rate();
    let inside = track.clips.iter().find_map(|clip| {
        let first = (clip.start * rate).round() as usize;
        let offset = at
            .checked_sub(first)
            .filter(|offset| *offset < clip.frames());
        offset.map(|offset| (clip, offset))
    });
    match inside {
        Some((clip, offset)) => {
            let sample = |channel: &Vec<f32>| channel.get(offset).copied().unwrap_or_default();
            clip.channels.iter().map(sample).collect()
        }
        None => vec![0.0; track.channels],
    }
}

/// The frame of the quietest sample of `track` beside a zero crossing within `reach` frames of
/// frame `near`, the nearer winning between equals; `near` itself when no crossing is so close.
pub(super) fn zero_crossing_near(track: &Track, near: usize, reach: usize) -> usize {
    let first = near.saturating_sub(reach);
    let end = (track.end() * track.rate()).round() as usize;
    let last = (near + reach).min(end.saturating_sub(1));
    // A frame more on each side tells whether the outermost frames lie beside a crossing.
    let window = Window::new(track, first.saturating_sub(1), last + 2);
    let distance = |at: usize| DISTANCE_PENALTY * at.abs_diff(near) as f32 / reach.max(1) as f32;
    let score = |at: &usize| window.level(*at) + distance(*at);
    (first..=last)
        .filter(|at| window.crosses_beside(*at))
        .min_by(|one, other| score(one).total_cmp(&score(other)))
        .unwrap_or(near)
}
