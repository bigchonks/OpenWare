//! Tracks shown as spectrograms, or as waveform and spectrogram together (audio.spectrogram): the
//! Track menu's Waveform, Spectrogram, Multi-view and Spectrogram Settings, the picture and its
//! vertical scale in Hz.

mod analysis;
mod divider;
mod menu;
mod picture;
mod scale;
#[cfg(test)]
mod tests;

use crate::model::project::{Project, Track};
use crate::model::session::Command;
use crate::model::spectrogram::{FrequencyScale, TrackView, changed_settings, picture_rows};
use crate::shared::json::Json::{self, Number};
use analysis::Analyser;

pub use divider::{multi_view_divider, multi_view_parts};
pub use menu::{editing_settings, settings_dialog, view_items};
pub use picture::spectrogram_region;
pub use scale::frequency_scale;

pub const COMMANDS: [Command; 4] = [
    Command::new("track.view", track_view),
    Command::new("track.multi-view", multi_view),
    Command::new("track.spectrogram-settings", spectrogram_settings),
    Command::new("track.spectrogram", track_spectrogram),
];

/// How many times across the visible time track.spectrogram averages the picture's columns at.
const AVERAGED_TIMES: usize = 64;

/// The index of the audio track `args` names, else of the focused track; only an audio track has
/// a spectrogram.
fn audio_track(project: &Project, args: &Json) -> Result<usize, String> {
    let index = project.chosen_track(args)?;
    match project.tracks[index].holds_audio() {
        true => Ok(index),
        false => Err("Only an audio track can show a spectrogram.".to_string()),
    }
}

/// Shows a track as a waveform or as a spectrogram, turning Multi-view off.
fn track_view(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = audio_track(project, args)?;
    let named = args.get("view").and_then(Json::as_str);
    let view = named.and_then(TrackView::named);
    let view = view.filter(|view| *view != TrackView::Multi);
    let view = view.ok_or("The view has to be waveform or spectrogram.")?;
    project.tracks[index].view = view;
    Ok(Json::Null)
}

/// Shows a track's waveform and spectrogram one above the other, or only its waveform again.
fn multi_view(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = audio_track(project, args)?;
    let track = &mut project.tracks[index];
    let on = match args.get("on") {
        None | Some(Json::Null) => track.view != TrackView::Multi,
        Some(Json::Bool(on)) => *on,
        Some(other) => return Err(format!("Multi-view cannot be switched {other}.")),
    };
    track.view = if on {
        TrackView::Multi
    } else {
        TrackView::Waveform
    };
    Ok(Json::Null)
}

/// Sets a track's spectrogram settings, as OK in Spectrogram Settings does.
fn spectrogram_settings(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = audio_track(project, args)?;
    let track = &mut project.tracks[index];
    track.spectrogram = changed_settings(&track.spectrogram, args)?;
    Ok(Json::Null)
}

/// What a track's spectrogram draws, or would draw in Spectrogram view: the frequencies at the
/// ends of its vertical scale, and for each channel the level of each pixel row from the bottom
/// up, averaged across the visible time.
fn track_spectrogram(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = audio_track(project, args)?;
    let track = &project.tracks[index];
    let analyser = Analyser::new(track, picture_rows(track));
    let view = &project.view;
    let step = (view.end - view.start) / AVERAGED_TIMES as f64;
    let times: Vec<f64> = (0..AVERAGED_TIMES)
        .map(|at| view.start + (at as f64 + 0.5) * step)
        .collect();
    let channel = |channel: usize| averaged_levels(&analyser, track, channel, &times);
    let channels = (0..track.channels).map(channel);
    let scale = FrequencyScale::of(track);
    let ends = [("bottom", Number(scale.bottom)), ("top", Number(scale.top))];
    Ok(Json::object([
        ("scale", Json::object(ends)),
        ("channels", channels.collect()),
    ]))
}

/// The level of each pixel row of `channel` of `track`, averaged over the columns at `times`
/// that lie in a clip; the floor of the picture where none does.
fn averaged_levels(analyser: &Analyser, track: &Track, channel: usize, times: &[f64]) -> Json {
    let rows = picture_rows(track);
    let columns: Vec<Vec<f32>> = times
        .iter()
        .filter_map(|time| analyser.column(track, channel, *time))
        .collect();
    let average = |row: usize| {
        let levels = columns.iter().map(|column| f64::from(column[row]));
        match columns.len() {
            0 => f64::from(analyser.floor()),
            count => levels.sum::<f64>() / count as f64,
        }
    };
    (0..rows).map(|row| Number(average(row))).collect()
}
