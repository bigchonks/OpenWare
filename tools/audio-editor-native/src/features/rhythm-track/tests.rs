use super::{COMMANDS, RHYTHM_TRACK};
use crate::model::project::Project;
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::signal::{RATE, peak};

/// The Duration Rhythm Track's dialog shows after `typed` is typed in.
fn duration(typed: &str) -> Option<f64> {
    let typed = Json::parse(typed).unwrap_or(Json::Null);
    let settings = RHYTHM_TRACK.settings(&Project::default(), None, &typed);
    settings.get("duration").and_then(Json::as_f64)
}

/// The times in seconds at which the beats of a Rhythm Track generated with `args` start, where
/// a sound follows at least 50 ms of silence, and its length in seconds.
fn beats(args: &str) -> (Vec<f64>, f64) {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let args = Json::parse(args).unwrap_or(Json::Null);
    assert_eq!(session.run("generate.rhythm-track", &args), Ok(Json::Null));
    let samples = &session.project.tracks[0].clips[0].channels[0];
    let mut quiet = usize::MAX;
    let mut starts = Vec::new();
    for (frame, sample) in samples.iter().enumerate() {
        if sample.abs() < 0.03 {
            quiet = quiet.saturating_add(1);
            continue;
        }
        if quiet > RATE as usize / 20 {
            starts.push(frame as f64 / RATE);
        }
        quiet = 0;
    }
    assert!((peak(samples) - 0.8).abs() < 0.01);
    (starts, samples.len() as f64 / RATE)
}

#[test]
fn duration_follows_the_bars_tempo_and_offset_unless_typed() {
    assert_eq!(duration("{}"), Some(32.0));
    assert_eq!(duration(r#"{"numberOfBars": 2}"#), Some(4.0));
    assert_eq!(duration(r#"{"numberOfBars": 2, "tempo": 60}"#), Some(8.0));
    assert_eq!(
        duration(r#"{"numberOfBars": 1, "startTimeOffset": 0.5}"#),
        Some(2.5)
    );
    assert_eq!(duration(r#"{"numberOfBars": 2, "duration": 3}"#), Some(3.0));
}

#[test]
fn every_beat_of_the_bars_sounds_from_the_start() {
    let (starts, length) = beats(r#"{"numberOfBars": 2}"#);
    assert_eq!(length, 4.0);
    let expected: Vec<f64> = (0..8).map(|beat| f64::from(beat) * 0.5).collect();
    assert_eq!(starts, expected);
}

#[test]
fn swing_moves_every_second_beat_by_up_to_a_third_of_a_beat() {
    let (starts, _) = beats(r#"{"numberOfBars": 1, "swingAmount": 1, "beatSound": "ping-short"}"#);
    let late = 0.5 + 0.5 / 3.0;
    assert_eq!(starts.len(), 4);
    assert!((starts[1] - late).abs() < 1e-4 && starts[2] == 1.0);
}
