use super::{COMMANDS, LIMITER, limit};
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::dynamics::{Curve, decibels, lowest_ahead};
use crate::shared::json::Json;

/// A second of a 440 Hz sine at 44,100 Hz peaking at 0.5, as tone.wav, -6.02 dB.
fn tone() -> Vec<f32> {
    let step = std::f32::consts::TAU * 440.0 / 44_100.0;
    (0..44_100u16)
        .map(|frame| 0.5 * (step * f32::from(frame)).sin())
        .collect()
}

/// The highest level among `samples`, in dB.
fn loudest(samples: &[f32]) -> f64 {
    let sizes = samples.iter().map(|sample| f64::from(sample.abs()));
    decibels(sizes.fold(0.0, f64::max))
}

/// The track's one channel after Limiter has run on all of it with the settings `args` types in,
/// checking that it made one step of the history named after it.
fn limited(args: Json) -> Vec<f32> {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let mut track = Track::new("tone", 44_100, vec![tone()]);
    (track.selected, session.project.selection.end) = (true, 1.0);
    session.project.tracks.push(track);
    assert_eq!(session.run("effect.limiter", &args), Ok(Json::Null));
    let names: Vec<&str> = session
        .project
        .history
        .steps
        .iter()
        .map(|step| step.name.as_str())
        .collect();
    assert_eq!(names.last(), Some(&"Limiter"));
    session
        .project
        .tracks
        .remove(0)
        .clips
        .remove(0)
        .channels
        .remove(0)
}

#[test]
fn the_dialog_opens_on_the_defaults_with_a_slider_beside_each_spinbutton() {
    let defaults = LIMITER.defaults();
    let shown = |arg: &str| defaults.get(arg).and_then(Json::as_f64);
    assert_eq!(shown("threshold"), Some(-5.0));
    assert_eq!(shown("makeUpTarget"), Some(-1.0));
    assert_eq!(shown("kneeWidth"), Some(2.0));
    assert_eq!(shown("lookahead"), Some(1.0));
    assert_eq!(shown("release"), Some(20.0));
    assert!(LIMITER.fields.iter().all(|field| field.slider));
    assert_eq!(LIMITER.fields[1].label, "Make-up target (dB)");
}

#[test]
fn the_peaks_stop_at_the_threshold_when_the_target_is_the_same() {
    let args = Json::object(
        [("threshold", -12.0), ("makeUpTarget", -12.0)]
            .map(|(arg, level)| (arg, Json::Number(level))),
    );
    let samples = limited(args);
    assert!(
        (loudest(&samples) + 12.0).abs() < 0.01,
        "{}",
        loudest(&samples)
    );
    assert!((loudest(&samples[22_050..]) + 12.0).abs() < 0.01);
}

#[test]
fn the_limited_peaks_are_raised_to_the_make_up_target() {
    let samples = limited(Json::object([("threshold", Json::Number(-10.0))]));
    assert!(
        (loudest(&samples) + 1.0).abs() < 0.01,
        "{}",
        loudest(&samples)
    );
}

#[test]
fn audio_below_the_knee_only_moves_by_the_make_up() {
    let mut channels = vec![vec![0.1, -0.1, 0.05]];
    let settings = LIMITER.settings(&Default::default(), None, &Json::Null);
    limit(&mut channels, &settings, 44_100.0);
    let raised: Vec<f32> = channels[0]
        .iter()
        .map(|sample| sample / 1.584_893)
        .collect();
    assert!(
        raised
            .iter()
            .zip([0.1, -0.1, 0.05])
            .all(|(a, b)| (a - b).abs() < 1e-6)
    );
}

#[test]
fn the_soft_knee_never_lets_a_level_past_the_threshold() {
    let curve = Curve {
        threshold: -10.0,
        ratio: f64::INFINITY,
        knee: 2.0,
    };
    let outputs = [-12.0, -11.0, -10.5, -10.0, -9.0, 0.0].map(|level| level + curve.change(level));
    assert_eq!(outputs[0], -12.0);
    assert!(outputs.iter().all(|&level| level <= -10.0));
    assert!(outputs.windows(2).all(|pair| pair[0] <= pair[1]));
}

#[test]
fn a_reduction_starts_as_far_ahead_as_the_lookahead_reaches() {
    let needed = [0.0, 0.0, 0.0, -6.0, 0.0, -3.0, 0.0];
    assert_eq!(
        lowest_ahead(&needed, 2),
        [0.0, -6.0, -6.0, -6.0, -3.0, -3.0, 0.0]
    );
    assert_eq!(lowest_ahead(&needed, 0), needed);
}
