//! A track's sample format, sample rate and Wave Color, resampling the selected tracks, and
//! mixing them into one track (audio.track-format).

use super::target;
use crate::model::project::{Clip, Project, Track};
use crate::model::{sample_format::SampleFormat, session::Command};
use crate::shared::{json::Json, mix, resample::resample};

pub const FORMAT_COMMANDS: [Command; 6] = [
    Command::new("track.format", set_format),
    Command::new("track.rate", set_rate),
    Command::new("track.wave-color", set_color),
    Command::new("tracks.resample", resample_selected),
    Command::new("tracks.mix-and-render", mix_and_render),
    Command::new("tracks.mix-and-render-new", mix_and_render_new),
];

/// The tokens of the Wave Color items, Instrument 1 to Instrument 4, which waveforms are drawn in.
pub const WAVE_COLORS: [&str; 4] = ["accent", "info", "success", "warning"];

/// The token `track`'s waveform is drawn in.
pub fn wave_color(track: &Track) -> &'static str {
    WAVE_COLORS
        .get(track.color)
        .copied()
        .unwrap_or(WAVE_COLORS[0])
}

/// Stores the samples of the track `args` names as its `format` names, as the Track menu's
/// Format items do: the PCM formats round each sample to their nearest step.
fn set_format(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = target(project, args)?;
    let format = args.get("format").and_then(Json::as_str);
    let format = format.and_then(SampleFormat::find);
    let format = format.ok_or("track.format needs pcm16, pcm24 or float32.")?;
    let track = &mut project.tracks[index];
    track.format = format;
    let samples = track.clips.iter_mut().flat_map(|clip| &mut clip.channels);
    samples
        .flatten()
        .for_each(|sample| *sample = format.store(*sample));
    let description = format!("Changed '{}' to {}", track.name, format.name);
    project.push_step("Format", description);
    Ok(Json::Null)
}

/// The rate in Hz `args` gives.
fn rate(args: &Json) -> Result<u32, String> {
    let rate = args.get("rate").and_then(Json::as_index);
    let rate = rate.filter(|rate| (1..=768_000).contains(rate));
    let wrong = || "The rate must be a whole number of Hz from 1 to 768000.".to_string();
    rate.map(|rate| rate as u32).ok_or_else(wrong)
}

/// Gives the track `args` names the rate `rate` without resampling, as the Track menu's Rate
/// items do, so its audio gets longer or shorter and lower or higher; its clips keep their places
/// relative to one another.
fn set_rate(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = target(project, args)?;
    let rate = rate(args)?;
    let track = &mut project.tracks[index];
    let stretch = track.rate() / f64::from(rate);
    track
        .clips
        .iter_mut()
        .for_each(|clip| clip.start *= stretch);
    track.rate = rate;
    let description = format!("Changed '{}' to {rate} Hz", track.name);
    project.push_step("Rate", description);
    Ok(Json::Null)
}

/// Gives the track `args` names the Wave Color its `instrument` numbers, from 1 to 4.
fn set_color(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = target(project, args)?;
    let instrument = args.get("instrument").and_then(Json::as_index);
    let instrument = instrument.filter(|number| (1..=WAVE_COLORS.len()).contains(number));
    let instrument = instrument.ok_or("track.wave-color needs an instrument from 1 to 4.")?;
    let track = &mut project.tracks[index];
    track.color = instrument - 1;
    let description = format!("Changed '{}' to Instrument {instrument}", track.name);
    project.push_step("Wave Color", description);
    Ok(Json::Null)
}

/// Resamples the selected tracks to the rate `args` gives, keeping their length and pitch, as
/// the Resample dialog's OK does.
fn resample_selected(project: &mut Project, args: &Json) -> Result<Json, String> {
    let rate = rate(args)?;
    if !project.tracks.iter().any(|track| track.selected) {
        return Err("Select the tracks to resample first.".to_string());
    }
    for track in project.tracks.iter_mut().filter(|track| track.selected) {
        let ratio = f64::from(rate) / track.rate();
        let clips = track.clips.iter_mut();
        clips.for_each(|clip| clip.channels = resample(&clip.channels, ratio));
        track.rate = rate;
    }
    let description = format!("Resampled the selected tracks to {rate} Hz");
    project.push_step("Resample", description);
    Ok(Json::Null)
}

fn mix_and_render(project: &mut Project, _: &Json) -> Result<Json, String> {
    render_selected(project, (true, "Mix and Render"))
}

fn mix_and_render_new(project: &mut Project, _: &Json) -> Result<Json, String> {
    render_selected(project, (false, "Mix and Render to New Track"))
}

/// Renders the selected tracks with their gain and pan into one selected track at the project
/// rate, as the step `name`: in their place when `replace`, else at the end of the project.
fn render_selected(project: &mut Project, (replace, name): (bool, &str)) -> Result<Json, String> {
    let first = project.tracks.iter().position(|track| track.selected);
    let first = first.ok_or("Select the tracks to mix and render first.")?;
    let mut track = rendered(project);
    track.selected = true;
    let description = format!("Rendered the selected tracks into '{}'", track.name);
    match replace {
        true => project.tracks.retain(|track| !track.selected),
        false => project
            .tracks
            .iter_mut()
            .for_each(|each| each.selected = false),
    }
    let at = if replace { first } else { project.tracks.len() };
    project.tracks.insert(at, track);
    (project.focus, project.selection.anchor) = (Some(at), Some(at));
    project.push_step(name, description);
    Ok(Json::Null)
}

/// The mix of the selected tracks over the time their clips span, as one track holding one clip:
/// named after the track when one is selected, else Mix, and mono unless one of them is stereo
/// or panned off the centre.
fn rendered(project: &Project) -> Track {
    let chosen: Vec<&Track> = project
        .tracks
        .iter()
        .filter(|track| track.selected)
        .collect();
    let name = match chosen.as_slice() {
        [track] => track.name.clone(),
        _ => "Mix".to_string(),
    };
    let clips = chosen.iter().flat_map(|track| &track.clips);
    let start = clips.map(|clip| clip.start).fold(f64::INFINITY, f64::min);
    let end = chosen.iter().map(|track| track.end()).fold(0.0, f64::max);
    let count = mix::channels_needed(chosen.iter().copied());
    let mut track = Track::empty(&name, project.rate, count);
    if start < end {
        let taps = project.preferences.taps("highQualitySampleRateConverter");
        let channels = mix::mix(&chosen, (start, end), (project.rate, count), taps);
        track.clips.push(Clip::new(name, start, channels));
    }
    track
}
