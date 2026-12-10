//! Measure RMS (audio.measure-rms): the RMS level of each channel of the selected audio, which the
//! Analyze menu shows in a message named after it.

use crate::model::process::selected_audio;
use crate::model::project::{Project, Track};
use crate::shared::json::Json;

/// The name of the Analyze menu's item and of the message it shows.
pub const NAME: &str = "Measure RMS";

/// Measures the RMS level of each channel of the selected audio of every selected audio track,
/// silent where no clip is, and resolves with the levels in dB and the message that reads them,
/// such as Mono -9.03 dB; changes nothing. Without audio selected it rejects as effects do.
pub(super) fn measure_rms(project: &mut Project, _: &Json) -> Result<Json, String> {
    let span = (project.selection.start, project.selection.end);
    let selected = project.tracks.iter().filter(|track| track.audio_selected());
    let levels: Vec<(&str, f64)> = selected.flat_map(|track| levels(track, span)).collect();
    if span.1 <= span.0 || levels.is_empty() {
        let example = "(for example, Ctrl + A to Select All)";
        return Err(format!(
            "Select the audio for {NAME} to use {example} then try again."
        ));
    }
    let read = levels.iter().map(|(name, db)| format!("{name} {db:.2} dB"));
    let message = read.collect::<Vec<_>>().join(", ");
    let rms = levels.iter().map(|(_, db)| Json::Number(*db)).collect();
    Ok(Json::object([
        ("rms", rms),
        ("message", message.as_str().into()),
    ]))
}

/// The RMS levels in dB of `track`'s audio over `span`, named as the message reads them: Mono, or
/// Left, Right and Stereo, which counts both channels.
fn levels(track: &Track, span: (f64, f64)) -> Vec<(&'static str, f64)> {
    let audio = selected_audio(track, span);
    let frames = audio.first().map_or(0, Vec::len).max(1) as f64;
    let squares = |samples: &Vec<f32>| samples.iter().map(|&s| f64::from(s).powi(2)).sum();
    let sums: Vec<f64> = audio.iter().map(squares).collect();
    let db = |sum: f64, channels: f64| 10.0 * (sum / (frames * channels)).log10();
    match sums[..] {
        [mono] => vec![("Mono", db(mono, 1.0))],
        [left, right, ..] => vec![
            ("Left", db(left, 1.0)),
            ("Right", db(right, 1.0)),
            ("Stereo", db(left + right, 2.0)),
        ],
        [] => Vec::new(),
    }
}
