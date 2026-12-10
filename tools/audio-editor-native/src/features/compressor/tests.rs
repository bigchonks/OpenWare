use super::{COMMANDS, COMPRESSOR, compress};
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::dynamics::decibels;
use crate::shared::json::Json;

/// The rate of the test audio, in frames a second.
const RATE: f64 = 44_100.0;

/// One second of a 440 Hz sine at 44,100 Hz peaking at `peak`, as tone.wav at 0.5.
fn tone(peak: f32) -> Vec<f32> {
    let phase = |frame: usize| 2.0 * std::f64::consts::PI * 440.0 * frame as f64 / RATE;
    (0..44_100)
        .map(|frame| peak * phase(frame).sin() as f32)
        .collect()
}

/// `samples` after Compressor with its defaults and the settings `typed` types in.
fn compressed(samples: Vec<f32>, typed: &str) -> Vec<f32> {
    let typed = Json::parse(typed).unwrap_or(Json::Null);
    let settings = COMPRESSOR.settings(&Default::default(), None, &typed);
    let mut channels = vec![samples];
    compress(&mut channels, &settings, RATE);
    channels.remove(0)
}

/// The level in dB of the root mean square of `samples`.
fn rms(samples: &[f32]) -> f64 {
    let sum: f64 = samples
        .iter()
        .map(|&sample| f64::from(sample).powi(2))
        .sum();
    decibels((sum / samples.len() as f64).sqrt())
}

/// The level in dB of the largest of `samples`.
fn peak(samples: &[f32]) -> f64 {
    decibels(f64::from(
        samples.iter().fold(0.0, |most, s| s.abs().max(most)),
    ))
}

#[test]
fn the_dialog_opens_on_the_defaults_with_a_slider_beside_each_spinbutton() {
    let labels: Vec<(&str, f64)> = COMPRESSOR
        .fields
        .iter()
        .map(|field| (field.label, field.default))
        .collect();
    let expected = [
        ("Threshold (dB)", -10.0),
        ("Make-up gain (dB)", 0.0),
        ("Knee width (dB)", 5.0),
        ("Ratio", 10.0),
        ("Lookahead (ms)", 1.0),
        ("Attack (ms)", 30.0),
        ("Release (ms)", 150.0),
    ];
    assert_eq!(labels, expected);
    assert!(COMPRESSOR.fields.iter().all(|field| field.slider));
    assert_eq!(COMPRESSOR.group, "Volume and Compression");
}

#[test]
fn a_level_above_the_threshold_comes_down_by_the_ratio_without_raising_the_peak() {
    let samples = compressed(tone(0.5), r#"{"threshold": -20, "ratio": 4}"#);
    let last_half = rms(&samples[22_050..]);
    assert!((-20.0..=-15.0).contains(&last_half), "{last_half} dB");
    assert!(peak(&samples) <= -6.0);
}

#[test]
fn a_level_below_the_knee_is_only_raised_by_the_make_up_gain() {
    let samples = compressed(tone(0.5), r#"{"threshold": 0, "makeUpGain": 6}"#);
    assert!(peak(&samples).abs() < 0.1, "{} dB", peak(&samples));
    let doubled = tone(0.5).into_iter().map(|sample| sample * 1.995_262);
    let pairs = samples.iter().zip(doubled);
    assert!(pairs.into_iter().all(|(a, b)| (a - b).abs() < 1e-5));
}

#[test]
fn the_channels_of_a_stereo_track_come_down_together_as_one_step() {
    let quiet: Vec<f32> = tone(0.05);
    let mut track = Track::new("stereo", 44_100, vec![tone(0.5), quiet.clone()]);
    track.selected = true;
    let mut session = Session::new(COMMANDS.to_vec(), None);
    session.project.selection.end = track.end();
    session.project.tracks = vec![track];
    let args = Json::object([("threshold", Json::Number(-30.0))]);
    assert_eq!(session.run("effect.compressor", &args), Ok(Json::Null));
    let steps = &session.project.history.steps;
    assert_eq!(
        steps.last().map(|step| step.name.as_str()),
        Some("Compressor")
    );
    let channels = &session.project.tracks[0].clips[0].channels;
    let (loud, quiet) = (&channels[0][22_050..], &channels[1][22_050..]);
    assert!(peak(loud) < -15.0, "{} dB", peak(loud));
    let gap = peak(loud) - peak(quiet);
    assert!((gap - 20.0).abs() < 0.5, "{gap} dB between the channels");
}
