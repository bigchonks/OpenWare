//! Exporting the mix of the project, or of the selection, as an audio file (audio.export), in
//! WAV, AIFF, FLAC, MP3, Ogg Vorbis or Opus (audio.export-formats).
//! Also Multiple files: a file per label or track (audio.multiple-export).

mod aiff;
mod dialog;
mod flac;
mod format_options;
mod formats;
#[cfg(test)]
mod formats_tests;
mod lossy;
mod metadata;
mod multiple;
mod sample_data;
#[cfg(test)]
mod tests;
mod wav;

pub use dialog::{ExportDialog, Outcome, export_as};
pub use metadata::{editing_tags, metadata_dialog, start_editing_tags};
pub use sample_data::{SAMPLE_DATA_EXPORT, SampleDataFile};
pub use sample_data::{ask_sample_data_file, save_sample_data};

use crate::model::session::Command;
use crate::model::{mixing::audible, project::Project, project::Track, spectrum};
use crate::shared::{json::Json, mix};
use openware_native::files;
use wav::FLOAT32;

/// Save, which writes the file its options describe to the path it is given.
/// Also edit.metadata and Sample Data Export.
pub const COMMANDS: [Command; 3] = [
    Command::saves("save", save, made),
    Command::new("edit.metadata", metadata::edit_metadata),
    Command::applies(&SAMPLE_DATA_EXPORT),
];

/// Exports as Export Audio's Export does: writes the mix `options` describe to `path` and resolves
/// with the file's name, which by default takes the format's extension. A setting it cannot
/// export rejects, and then nothing is written. The format project saves the project file
/// instead, as Save Project does, the format output what the playback device was sent, and
/// the format labels the labels, as Export Labels does.
/// contrast/spectrum/sample-data save Contrast/Frequency Analysis/Sample Data; timer, its file.
fn save(project: &mut Project, args: &Json) -> Result<Json, String> {
    let options = args.get("options").unwrap_or(&Json::Null);
    let format = options
        .get("format")
        .and_then(Json::as_str)
        .unwrap_or("wav");
    let path = args.get("path").and_then(Json::as_str).unwrap_or_default();
    let name = options.get("name").and_then(Json::as_str);
    if let Some(split) = options.get("split").and_then(Json::as_str) {
        return multiple::save_multiple(project, (options, split), path);
    }
    let bytes = match format {
        "project" => return project.save_file(path, name),
        "timer" => return timed(project, path, name),
        "output" => wav::wav(&sent(project), project.rate, &FLOAT32),
        "labels" => project.labels_file(name)?,
        "midi" => project.midi_file()?,
        "contrast" => project
            .effects
            .contrast
            .report(project.title())
            .into_bytes(),
        "spectrum" => spectrum::text(project, spectrum::Settings::read(options)?)?.into_bytes(),
        "sample-data" => sample_data::text(project, options)?.into_bytes(),
        "macro-files" => macro_files(project)?,
        _ => audio_file(project, format, options)?,
    };
    files::write(path, &bytes).map_err(|error| format!("{path} cannot be written: {error}"))?;
    let name = name.map_or_else(
        || format!("{}.{}", project.title(), extension(format)),
        str::to_string,
    );
    Ok(name.as_str().into())
}

/// The audio file `options` describe, which save writes to its path.
fn audio_file(project: &Project, format: &str, options: &Json) -> Result<Vec<u8>, String> {
    // Opus codes at 48 kHz only.
    let rate = (format == "opus").then_some(lossy::OPUS_RATE);
    let (audio, rate) = mixed(project, range(project, options)?, options, rate)?;
    let dither = project.preferences.text("highQualityDither");
    let file = formats::encode(format, &audio, (rate, dither), options)?;
    Ok(metadata::tagged(file, format, &project.tags))
}

/// The audio file save makes with `options`, named after the project, for a macro to keep.
fn made(project: &Project, options: &Json) -> Result<(String, Vec<u8>), String> {
    let format = options.get("format").and_then(Json::as_str);
    let format = format.unwrap_or("wav");
    let file = audio_file(project, format, options)?;
    Ok((format!("{}.{}", project.title(), extension(format)), file))
}

/// The files the last run of a macro on files made, in one ZIP.
fn macro_files(project: &Project) -> Result<Vec<u8>, String> {
    if project.macro_files.is_empty() {
        return Err("No macro has been run on files yet.".to_string());
    }
    Ok(multiple::zip(&project.macro_files))
}

/// Saves file `name` of the last timer recording's auto save/export, from its project.
fn timed(project: &Project, path: &str, name: Option<&str>) -> Result<Json, String> {
    let timer = project.timer.as_ref();
    let made = timer.and_then(|timer| Some((timer.made.as_deref()?, &timer.files)));
    let (made, files) = made.ok_or("No timer recording has ended.")?;
    let named = |options: &&Json| options.get("name").and_then(Json::as_str) == name;
    let options = files
        .iter()
        .find(named)
        .ok_or("The timer recording made no such file.")?;
    let args = Json::object([("path", path.into()), ("options", options.clone())]);
    save(&mut made.clone(), &args)
}

/// The extension of a file of `format`.
fn extension(format: &str) -> &str {
    match format {
        "output" => "wav",
        "midi" => "mid",
        "labels" | "contrast" | "spectrum" | "sample-data" => "txt",
        "macro-files" => "zip",
        other => other,
    }
}

/// The mix an export holds, as its options describe it, at the rate they give, or at `fixed`
/// for a format that has one; with that rate.
fn mixed(
    project: &Project,
    (tracks, span): (Vec<&Track>, (f64, f64)),
    options: &Json,
    fixed: Option<u32>,
) -> Result<(Vec<Vec<f32>>, u32), String> {
    let mono = mix::channels_needed(tracks.iter().copied());
    let channels = whole(options, "channels", mono, |count| (1..=2).contains(&count))?;
    let rates = 1..=768_000;
    let rate = whole(options, "rate", project.rate as usize, |rate| {
        rates.contains(&rate)
    })?;
    let rate = fixed.unwrap_or(rate as u32);
    let taps = project.preferences.taps("highQualitySampleRateConverter");
    Ok((mix::mix(&tracks, span, (rate, channels), taps), rate))
}

/// What the playback device was sent during the last playback, from its start to its end, at the
/// project rate.
fn sent(project: &Project) -> Vec<Vec<f32>> {
    mix::played(project, project.transport.sent, project.rate)
}

/// What an export holds: every track heard over the whole project, or for the selection range
/// the selected tracks heard over the selected time; then the time it spans, from the first clip
/// on with trimBlank.
fn range<'a>(project: &'a Project, options: &Json) -> Result<(Vec<&'a Track>, (f64, f64)), String> {
    let selection = match options.get("range").and_then(Json::as_str) {
        None | Some("project") => false,
        Some("selection") => true,
        Some(other) => return Err(format!("{other} is not a range to export.")),
    };
    let tracks = heard(project, |track| track.selected || !selection)?;
    let (mut start, end) = match selection {
        true => (project.selection.start, project.selection.end),
        false => (
            0.0,
            tracks.iter().map(|track| track.end()).fold(0.0, f64::max),
        ),
    };
    if options.get("trimBlank") == Some(&Json::Bool(true)) {
        let clips = tracks.iter().flat_map(|track| &track.clips);
        start = clips.map(|clip| clip.start).fold(end, f64::min).max(start);
    }
    if tracks.is_empty() || end <= start {
        return Err("There is no audio to export.".to_string());
    }
    Ok((tracks, (start, end)))
}

/// The tracks `chosen` picks that playback and export hear; when it picks some but none is heard,
/// the export rejects, as all audio is muted.
fn heard(project: &Project, chosen: impl Fn(&Track) -> bool) -> Result<Vec<&Track>, String> {
    let chosen: Vec<&Track> = project
        .tracks
        .iter()
        .filter(|track| chosen(track))
        .collect();
    let heard: Vec<&Track> = chosen
        .iter()
        .copied()
        .filter(audible(&project.tracks))
        .collect();
    match heard.is_empty() && !chosen.is_empty() {
        true => Err("All audio is muted.".to_string()),
        false => Ok(heard),
    }
}

/// A whole-number option, or `default` when it is left out; one that is not `allowed` rejects.
fn whole(
    options: &Json,
    name: &str,
    default: usize,
    allowed: impl Fn(usize) -> bool,
) -> Result<usize, String> {
    let Some(value) = options.get(name).filter(|value| **value != Json::Null) else {
        return Ok(default);
    };
    let number = value.as_index().filter(|number| allowed(*number));
    number.ok_or_else(|| format!("The {name} cannot be {value}."))
}
