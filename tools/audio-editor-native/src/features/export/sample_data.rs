//! Tools > Sample Data Export (audio.sample-data): selected samples as text, format sample-data.

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::{process::selected_audio, project::Project, session::Request};
use crate::shared::chosen_files::Asked;
use crate::shared::json::{Json, set};
use crate::shared::text::translate;
use openware_native::files::{self, Ask};
use openware_native::text::t;

const NAME: &str = "Sample Data Export";

/// Include header information options: 0, 2, 3 and 4 lines.
const HEADERS: [(&str, &str); 4] = [
    ("None", "none"),
    ("Minimal", "minimal"),
    ("Standard", "standard"),
    ("All", "all"),
];

/// The dialog; Apply saves, its command gives the text.
pub const SAMPLE_DATA_EXPORT: Effect = Effect {
    fields: &[
        Field::number("limitOutputToFirst", "Limit output to first", (1.0, 1e9))
            .at(100.0)
            .whole()
            .plain(),
        Field::choice(
            "measurementScale",
            "Measurement scale",
            &[("dB", "db"), ("Linear", "linear")],
        ),
        Field::choice(
            "index",
            "Index (text files only)",
            &[
                ("None", "none"),
                ("Sample Count", "sample-count"),
                ("Time Indexed", "time"),
            ],
        ),
        Field::choice(
            "includeHeaderInformation",
            "Include header information",
            &HEADERS,
        ),
        Field::text("optionalHeaderText", "Optional header text", ""),
        Field::choice(
            "channelLayoutForStereo",
            "Channel layout for stereo",
            &[
                ("L-R on Same Line", "same-line"),
                ("Alternate Lines", "alternate-lines"),
                ("L Channel First", "left-first"),
            ],
        ),
    ],
    ..Effect::immediate(
        NAME,
        "tools.sample-data-export",
        "Tools",
        Process::Project(|project, options| Ok(text(project, options)?.as_str().into())),
    )
};

/// First selected track's selection as text, by `options`.
pub(super) fn text(project: &Project, options: &Json) -> Result<String, String> {
    SAMPLE_DATA_EXPORT.needs_audio(project)?;
    let settings = SAMPLE_DATA_EXPORT.settings(project, None, options);
    let track = project.tracks.iter().find(|track| track.audio_selected());
    let track = track.ok_or("Select an audio track.")?;
    let (start, rate) = (project.selection.start, track.rate());
    let mut audio = selected_audio(track, (start, project.selection.end));
    let limit = number(&settings, "limitOutputToFirst") as usize;
    audio.iter_mut().for_each(|channel| channel.truncate(limit));
    let option = |arg| settings.get(arg).and_then(Json::as_str).unwrap_or_default();
    let linear = option("measurementScale") == "linear";
    let lines = laid_out(&audio, option("channelLayoutForStereo")).into_iter();
    let lines = lines.map(|(i, values)| {
        let values: Vec<String> = values.into_iter().map(|x| shown(x, linear)).collect();
        index(option("index"), i, start + i as f64 / rate) + &values.join("\t")
    });
    let level = HEADERS
        .iter()
        .position(|(_, arg)| *arg == option("includeHeaderInformation"));
    let shown_lines = level.map_or(0, |level| [0, 2, 3, 4][level]);
    let header = header(&audio, rate, linear).into_iter().take(shown_lines);
    let optional = Some(option("optionalHeaderText").to_string()).filter(|text| !text.is_empty());
    let lines: Vec<String> = optional.into_iter().chain(header).chain(lines).collect();
    Ok(lines.join("\n") + "\n")
}

/// A sample as written, linear or in dB.
fn shown(sample: f32, linear: bool) -> String {
    match linear {
        true => written(sample.into()),
        false => written(20.0 * f64::from(sample.abs()).log10()),
    }
}

/// A value to six decimals; -inf for silence in dB.
fn written(value: f64) -> String {
    match value.is_finite() {
        true => format!("{value:.6}"),
        false => "-inf".into(),
    }
}

/// Index prefix: nothing, sample number `i`, or time `at`.
fn index(index: &str, i: usize, at: f64) -> String {
    match index {
        "sample-count" => format!("{i}\t"),
        "time" => format!("{}\t", written(at)),
        _ => String::new(),
    }
}

/// Each line's index and values, by Channel layout for stereo.
fn laid_out(audio: &[Vec<f32>], layout: &str) -> Vec<(usize, Vec<f32>)> {
    let frames = audio.first().map_or(0, Vec::len);
    match layout {
        "alternate-lines" => (0..frames)
            .flat_map(|i| audio.iter().map(move |channel| (i, vec![channel[i]])))
            .collect(),
        "left-first" => audio
            .iter()
            .flat_map(|channel| channel.iter().enumerate().map(|(i, x)| (i, vec![*x])))
            .collect(),
        _ => (0..frames)
            .map(|i| (i, audio.iter().map(|channel| channel[i]).collect()))
            .collect(),
    }
}

/// All's header lines; Minimal shows 2, Standard 3.
fn header(audio: &[Vec<f32>], rate: f64, linear: bool) -> [String; 4] {
    let samples = audio.concat();
    let frames = audio.first().map_or(0, Vec::len);
    let peak = samples.iter().fold(0.0f32, |peak, x| peak.max(x.abs()));
    let squares: f32 = samples.iter().map(|x| x * x).sum();
    let rms = (squares / samples.len().max(1) as f32).sqrt();
    let scale = if linear { "linear" } else { "dB" };
    let (peak_db, rms_db) = (shown(peak, false), shown(rms, false));
    [
        format!("Sample Rate: {rate} Hz. Sample values on {scale} scale."),
        format!(
            "Length processed: {frames} samples, {} seconds.",
            written(frames as f64 / rate)
        ),
        format!(
            "Peak amplitude: {} (lin) {peak_db} dB. Unweighted RMS: {rms_db} dB.",
            shown(peak, true)
        ),
        format!("Channels: {}.", audio.len()),
    ]
}

/// The save dialog Apply opens, with the options of the save.
pub type SampleDataFile = Asked<Json>;

/// Apply at `at` of `requests` asks for the file of a save with its options instead.
pub fn ask_sample_data_file(requests: &mut Vec<Request>, at: usize) -> Option<SampleDataFile> {
    let (_, options) = (at < requests.len()).then(|| requests.remove(at))?;
    let ask = Ask::new(translate(NAME)).kind(t("Text files"), &["txt"]);
    let picking = files::save(&ask.named("sample-data.txt"));
    Some(Asked::new(picking, options))
}

/// The save to the file chosen in `asked`, once it is; cancel drops it.
pub fn save_sample_data(asked: &mut Option<SampleDataFile>) -> Option<Request> {
    let (paths, mut options) = Asked::answered(asked)?;
    set(&mut options, "format", "sample-data".into());
    let path = paths.first()?.to_string_lossy().as_ref().into();
    let args = [("path", path), ("options", options)];
    Some(("save", Json::object(args)))
}
