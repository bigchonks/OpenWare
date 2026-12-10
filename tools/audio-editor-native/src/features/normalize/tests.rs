use super::{COMMANDS, NORMALIZE};
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// -1 dB as a level: the peak Normalize reaches by default.
const MINUS_ONE_DB: f32 = 0.891_250_9;

/// The channels of a selected track at 4 Hz holding `channels` in one clip, after Normalize with
/// the settings `args` types in has been applied to all of it.
fn normalized(channels: Vec<Vec<f32>>, args: &str) -> Vec<Vec<f32>> {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let mut track = Track::new("levels", 4, channels);
    track.selected = true;
    session.project.selection.end = track.end();
    session.project.tracks = vec![track];
    let args = Json::parse(args).expect("the settings are JSON");
    let applied = session.run("effect.normalize", &args);
    assert_eq!(applied, Ok(Json::Null));
    let step = session.project.history.steps.last().map(|step| &step.name);
    assert_eq!(step.map(String::as_str), Some("Normalize"));
    session.project.tracks.remove(0).clips.remove(0).channels
}

/// Whether each sample of `samples` is within a millionth of its match in `expected`.
fn near(samples: &[f32], expected: &[f32]) -> bool {
    let pairs = samples.iter().zip(expected);
    samples.len() == expected.len() && pairs.into_iter().all(|(a, b)| (a - b).abs() < 1e-6)
}

#[test]
fn the_dialog_opens_centring_and_reaching_a_peak_of_minus_one_db() {
    let defaults = NORMALIZE.defaults();
    let value = |arg: &str| defaults.get(arg).cloned();
    assert_eq!(value("removeDcOffset"), Some(Json::Bool(true)));
    assert_eq!(value("normalizePeakAmplitude"), Some(Json::Bool(true)));
    assert_eq!(value("peakAmplitude"), Some(Json::Number(-1.0)));
    let independent = value("normalizeStereoChannelsIndependently");
    assert_eq!(independent, Some(Json::Bool(false)));
    assert_eq!(NORMALIZE.group, "Volume and Compression");
}

#[test]
fn normalize_scales_the_peak_to_minus_one_db_by_default() {
    let channels = normalized(vec![vec![0.5, -0.25, 0.25, -0.5]], "{}");
    let half = MINUS_ONE_DB / 2.0;
    assert!(near(
        &channels[0],
        &[MINUS_ONE_DB, -half, half, -MINUS_ONE_DB]
    ));
}

#[test]
fn normalize_takes_away_the_dc_offset_before_finding_the_peak() {
    let offset = vec![vec![0.6, 0.4, 0.6, 0.4]];
    let channels = normalized(offset.clone(), "{}");
    let one = MINUS_ONE_DB;
    assert!(near(&channels[0], &[one, -one, one, -one]));
    let centred = normalized(offset, r#"{"normalizePeakAmplitude": false}"#);
    assert!(near(&centred[0], &[0.1, -0.1, 0.1, -0.1]));
}

#[test]
fn stereo_channels_share_one_gain_unless_normalized_independently() {
    let stereo = || vec![vec![0.5, -0.5, 0.0, 0.0], vec![0.25, -0.25, 0.0, 0.0]];
    let half_db = r#"{"peakAmplitude": -6.0206}"#;
    let joint = normalized(stereo(), half_db);
    assert!(near(&joint[0], &[0.5, -0.5, 0.0, 0.0]));
    assert!(near(&joint[1], &[0.25, -0.25, 0.0, 0.0]));
    let alone = r#"{"peakAmplitude": -6.0206, "normalizeStereoChannelsIndependently": true}"#;
    let independent = normalized(stereo(), alone);
    assert!(near(&independent[1], &[0.5, -0.5, 0.0, 0.0]));
}

#[test]
fn a_silent_channel_stays_silent() {
    let independent = r#"{"normalizeStereoChannelsIndependently": true}"#;
    let channels = normalized(vec![vec![0.5, -0.5], vec![0.0, 0.0]], independent);
    assert!(near(&channels[0], &[MINUS_ONE_DB, -MINUS_ONE_DB]));
    assert_eq!(channels[1], [0.0, 0.0]);
}
