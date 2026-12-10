//! Where the clips start and end on the tracks that the cursor and selection commands act on.

use crate::model::project::{Clip, Project, Track};

/// How far apart two times may lie and still count as the same, in seconds.
pub const SAME_TIME: f64 = 1e-9;

/// The start and end of each clip on the selected tracks, or on every track while none is
/// selected, earliest start first.
pub fn clip_spans(project: &Project) -> Vec<(f64, f64)> {
    let selected = project.tracks.iter().filter(|track| track.selected);
    let mut tracks: Vec<&Track> = selected.collect();
    if tracks.is_empty() {
        tracks = project.tracks.iter().collect();
    }
    let spans = |track: &&Track| {
        let (rate, clips) = (track.rate(), track.clips.iter());
        let span = |clip: &Clip| (clip.start, clip.end(rate));
        clips.map(span).collect::<Vec<(f64, f64)>>()
    };
    let mut spans: Vec<(f64, f64)> = tracks.iter().flat_map(spans).collect();
    spans.sort_by(|one, other| one.0.total_cmp(&other.0));
    spans
}

/// The clip starts and ends of [`clip_spans`], earliest first.
pub fn clip_boundaries(project: &Project) -> Vec<f64> {
    let spans = clip_spans(project).into_iter();
    let mut times: Vec<f64> = spans.flat_map(|(start, end)| [start, end]).collect();
    times.sort_by(f64::total_cmp);
    times
}

/// The nearest clip start or end before `time`, if there is one.
pub fn boundary_before(project: &Project, time: f64) -> Option<f64> {
    let mut times = clip_boundaries(project).into_iter().rev();
    times.find(|at| *at < time - SAME_TIME)
}

/// The nearest clip start or end after `time`, if there is one.
pub fn boundary_after(project: &Project, time: f64) -> Option<f64> {
    let mut times = clip_boundaries(project).into_iter();
    times.find(|at| *at > time + SAME_TIME)
}
