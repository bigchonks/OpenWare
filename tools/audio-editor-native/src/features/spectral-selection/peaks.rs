//! The spectral peaks of the selected audio, which Next Higher and Next Lower Peak Frequency move
//! the selected frequencies to.

use crate::model::project::{Project, Track};
use crate::model::spectrum::{SIZES, Settings, plot};

/// The Blackman-Harris window among Frequency Analysis's functions: its side lobes lie more than
/// DEPTH below its main lobe, so that only real peaks stand out.
const BLACKMAN_HARRIS: usize = 5;

/// The largest window the peaks are found with, as an index of Frequency Analysis's sizes:
/// 16384 samples, whose bins lie a few Hz apart at the usual rates.
const LARGEST_SIZE: usize = 7;

/// How far either side of a peak nothing in the spectrum is louder, as a ratio of frequencies: a
/// sixth of an octave, 2 to the power of 1/6. A peak this close to the band's centre is the one
/// the centre already lies on.
const NEIGHBOURHOOD: f64 = 1.122_462_048_309_373;

/// How far below the loudest point of the spectrum a peak may lie, in dB.
const DEPTH: f64 = 60.0;

/// Which way the band moves.
#[derive(Clone, Copy)]
pub enum Direction {
    Higher,
    Lower,
}

impl Direction {
    fn word(self) -> &'static str {
        match self {
            Direction::Higher => "above",
            Direction::Lower => "below",
        }
    }
}

/// The frequency of the nearest peak of the selected audio's spectrum beyond `center` Hz in
/// `direction`; the problem when no audio is selected or no peak lies that way.
pub fn next_peak(project: &Project, center: f64, direction: Direction) -> Result<f64, String> {
    let selection = &project.selection;
    let selected = project.tracks.iter().any(Track::audio_selected);
    if selection.end <= selection.start || !selected {
        return Err("Select some audio first, so that its spectrum has peaks to find.".into());
    }
    let points = plot(project, analysis(project))?;
    let peaks = peaks(&points).into_iter();
    let found = match direction {
        Direction::Higher => peaks
            .filter(|hz| *hz > center * NEIGHBOURHOOD)
            .reduce(f64::min),
        Direction::Lower => peaks
            .filter(|hz| *hz < center / NEIGHBOURHOOD)
            .reduce(f64::max),
    };
    let word = direction.word();
    found.ok_or_else(|| format!("The selected audio has no spectral peak {word} {center:.0} Hz."))
}

/// The spectrum the peaks are found in: Spectrum with a Blackman-Harris window, the largest of
/// Frequency Analysis's sizes that the selected audio fills, so that no window is padded with
/// silence, up to the largest the peaks use.
fn analysis(project: &Project) -> Settings {
    let selection = &project.selection;
    let selected = project.tracks.iter().find(|track| track.audio_selected());
    let rate = selected.map_or(0.0, Track::rate);
    let samples = (selection.end - selection.start) * rate;
    let fills = |size: &str| size.parse::<f64>().is_ok_and(|size| size <= samples);
    let size = SIZES.into_iter().rposition(fills).unwrap_or_default();
    Settings {
        algorithm: 0,
        size: size.min(LARGEST_SIZE),
        function: BLACKMAN_HARRIS,
    }
}

/// The frequencies of the peaks of `points`, a spectrum as (Hz, dB) from the lowest frequency up:
/// the points no quieter than DEPTH below the loudest that nothing within the neighbourhood
/// either side outdoes.
fn peaks(points: &[(f64, f64)]) -> Vec<f64> {
    let levels = points.iter().map(|(_, level)| *level);
    let floor = levels.fold(f64::NEG_INFINITY, f64::max) - DEPTH;
    let loud = points.iter().filter(|(_, level)| *level >= floor);
    loud.filter(|point| outdoes_neighbours(points, **point))
        .map(|(hz, _)| *hz)
        .collect()
}

/// Whether nothing in `points` within the neighbourhood of `point` is louder than it.
fn outdoes_neighbours(points: &[(f64, f64)], (hz, level): (f64, f64)) -> bool {
    let from = points.partition_point(|(other, _)| *other < hz / NEIGHBOURHOOD);
    let to = points.partition_point(|(other, _)| *other <= hz * NEIGHBOURHOOD);
    points[from..to].iter().all(|(_, other)| *other <= level)
}
