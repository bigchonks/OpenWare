//! Selecting a range of frequencies as well as time (audio.spectral-selection): the Spectral
//! Selection toolbar, Select > Spectral, and dragging in a spectrogram.

mod band_drag;
mod peaks;
#[cfg(test)]
mod tests;
mod toolbar;

use crate::model::band::{Band, HIGHEST_FREQUENCY};
use crate::model::project::Project;
use crate::model::session::Command;
use crate::shared::json::Json;
use peaks::{Direction, next_peak};

pub use band_drag::{band_drag, band_rows};
pub use toolbar::toolbar;

pub const COMMANDS: [Command; 5] = [
    Command::new("select.frequencies", select_frequencies),
    Command::new("select.spectral-toggle", spectral_toggle),
    Command::new("select.next-higher-peak", next_higher_peak),
    Command::new("select.next-lower-peak", next_lower_peak),
    Command::new("view.spectral-selection-mode", spectral_selection_mode),
];

/// The Spectral Selection toolbar's modes: the id view.spectral-selection-mode takes, the
/// option's name, and the two fields it shows.
const MODES: [(&str, &str, [Field; 2]); 2] = [
    (
        "low-high",
        "Low and High frequencies",
        [Field::Low, Field::High],
    ),
    (
        "center-width",
        "Center frequency and Width",
        [Field::Center, Field::Width],
    ),
];

/// What a field of the Spectral Selection toolbar shows of the selected frequencies.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Field {
    Low,
    High,
    Center,
    Width,
}

/// The edge `name` of `args`, if it gives one: a number of Hz above 0 and up to the highest
/// frequency; the problem when it is anything else.
fn edge(args: &Json, (name, label): (&str, &str)) -> Result<Option<f64>, String> {
    let Some(given) = args.get(name) else {
        return Ok(None);
    };
    let hz = given
        .as_f64()
        .filter(|hz| *hz > 0.0 && *hz <= HIGHEST_FREQUENCY);
    let wrong = || {
        format!(
            "{label} has to be a frequency above 0 and up to {HIGHEST_FREQUENCY} Hz, not {given}."
        )
    };
    hz.map(Some).ok_or_else(wrong)
}

/// Selects the frequencies from `low` to `high` Hz; an edge left out stays.
fn select_frequencies(project: &mut Project, args: &Json) -> Result<Json, String> {
    let low = edge(args, ("low", "Low frequency"))?;
    let high = edge(args, ("high", "High frequency"))?;
    let band = &mut project.selection.band;
    let changed = Band {
        low: low.or(band.low),
        high: high.or(band.high),
    };
    if let (Some(low), Some(high)) = (changed.low, changed.high)
        && low >= high
    {
        return Err(format!(
            "Low frequency, {low} Hz, has to be below High frequency, {high} Hz."
        ));
    }
    *band = changed;
    Ok(Json::Null)
}

/// Clears the selected frequencies, keeping them for later; while none are selected, selects
/// the ones it last cleared again.
fn spectral_toggle(project: &mut Project, _: &Json) -> Result<Json, String> {
    let selection = &mut project.selection;
    if selection.band.is_empty() {
        selection.band = selection.cleared_band;
    } else {
        selection.cleared_band = selection.band;
        selection.band = Band::default();
    }
    Ok(Json::Null)
}

fn next_higher_peak(project: &mut Project, _: &Json) -> Result<Json, String> {
    snap_to_peak(project, Direction::Higher)
}

fn next_lower_peak(project: &mut Project, _: &Json) -> Result<Json, String> {
    snap_to_peak(project, Direction::Lower)
}

/// Moves the selected frequencies, keeping their width in octaves, so that their centre lies on
/// the next spectral peak of the selected audio in `direction`.
fn snap_to_peak(project: &mut Project, direction: Direction) -> Result<Json, String> {
    let band = project.selection.band;
    let (Some(center), Some(octaves)) = (band.center(), band.octaves()) else {
        return Err(
            "Select a low and a high frequency first, so that the band has a centre to move."
                .into(),
        );
    };
    let peak = next_peak(project, center, direction)?;
    project.selection.band = Band::around(peak, octaves);
    Ok(Json::Null)
}

/// Sets what the Spectral Selection toolbar shows: low-high or center-width.
fn spectral_selection_mode(project: &mut Project, args: &Json) -> Result<Json, String> {
    let mode = args.get("mode").and_then(Json::as_str).unwrap_or_default();
    let known = MODES.iter().find(|(id, ..)| *id == mode);
    let known = known.ok_or_else(|| {
        format!("{mode:?} is not a spectral selection mode: it is low-high or center-width.")
    })?;
    project.spectral_selection_mode = known.0;
    Ok(Json::Null)
}
