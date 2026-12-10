use super::COMMANDS;
use crate::model::session::Session;
use crate::model::spectrogram::{FrequencyScale, TrackView};
use crate::shared::json::Json::{self, Bool, Number};
use crate::shared::signal::{session, sines};

/// A session with a second of `frequencies` on one track, its view the first second.
fn tone(frequencies: &[f64]) -> Session {
    let mut session = session(&COMMANDS, &sines(frequencies));
    session.project.view.end = 1.0;
    session
}

/// The arguments of a command on the first track, with `more`.
fn on_track<'a>(more: impl IntoIterator<Item = (&'a str, Json)>) -> Json {
    Json::object([("track", Number(0.0))].into_iter().chain(more))
}

/// The rows of the first channel track.spectrogram gives, bottom first.
fn first_channel(session: &mut Session) -> Vec<f64> {
    let drawn = session.run("track.spectrogram", &on_track([]));
    let drawn = drawn.unwrap_or(Json::Null);
    let channels = drawn
        .get("channels")
        .map(Json::as_array)
        .unwrap_or_default();
    let rows = channels.first().map(Json::as_array).unwrap_or_default();
    rows.iter().filter_map(Json::as_f64).collect()
}

/// Where the loudest row lies, as a share of the height from the bottom.
fn loudest_share(rows: &[f64]) -> f64 {
    let loudest = (0..rows.len()).max_by(|a, b| rows[*a].total_cmp(&rows[*b]));
    (loudest.unwrap_or_default() as f64 + 0.5) / rows.len() as f64
}

#[test]
fn the_views_switch_and_either_one_turns_multi_view_off() {
    let mut session = tone(&[440.0]);
    let multi = session.run("track.multi-view", &on_track([("on", Bool(true))]));
    assert_eq!(multi, Ok(Json::Null));
    assert_eq!(session.project.tracks[0].view, TrackView::Multi);
    let view = on_track([("view", "spectrogram".into())]);
    assert_eq!(session.run("track.view", &view), Ok(Json::Null));
    assert_eq!(session.project.tracks[0].view, TrackView::Spectrogram);
    let _ = session.run("track.multi-view", &on_track([]));
    let _ = session.run("track.multi-view", &on_track([]));
    assert_eq!(session.project.tracks[0].view, TrackView::Waveform);
}

#[test]
fn bad_views_and_settings_change_nothing() {
    let mut session = tone(&[440.0]);
    let before = session.project.tracks[0].clone();
    let bad = [
        ("track.view", on_track([("view", "multi".into())])),
        ("track.multi-view", on_track([("on", Number(1e9))])),
        (
            "track.spectrogram-settings",
            on_track([("windowSize", Number(1e9))]),
        ),
        (
            "track.spectrogram-settings",
            on_track([("scale", "bel".into())]),
        ),
        (
            "track.spectrogram-settings",
            on_track([("maxFrequency", Number(0.0))]),
        ),
    ];
    for (command, args) in bad {
        assert!(session.run(command, &args).is_err(), "{command} {args}");
    }
    assert_eq!(session.project.tracks[0], before);
}

#[test]
fn a_tone_is_brightest_at_its_frequency_on_a_linear_scale() {
    let mut session = tone(&[440.0]);
    let linear = [
        ("scale", "linear".into()),
        ("minFrequency", Number(0.0)),
        ("maxFrequency", Number(8000.0)),
    ];
    let set = session.run("track.spectrogram-settings", &on_track(linear));
    assert_eq!(set, Ok(Json::Null));
    let share = loudest_share(&first_channel(&mut session));
    assert!((share - 440.0 / 8000.0).abs() < 0.01, "{share}");
}

#[test]
fn every_algorithm_finds_the_tone_on_the_mel_scale() {
    for algorithm in ["frequencies", "reassignment", "pitch-eac"] {
        let mut session = tone(&[1000.0]);
        let settings = on_track([("algorithm", algorithm.into())]);
        let _ = session.run("track.spectrogram-settings", &settings);
        let scale = FrequencyScale::of(&session.project.tracks[0]);
        let share = loudest_share(&first_channel(&mut session));
        let expected = scale.share_of(1000.0);
        assert!(
            (share - expected).abs() < 0.03,
            "{algorithm}: {share} {expected}"
        );
    }
}

#[test]
fn each_scale_finds_again_the_frequency_it_places() {
    for kind in ["linear", "logarithmic", "mel", "bark", "erb", "period"] {
        let scale = FrequencyScale {
            kind,
            bottom: 20.0,
            top: 20_000.0,
        };
        for frequency in [20.0, 440.0, 5000.0, 20_000.0] {
            let found = scale.frequency_at(scale.share_of(frequency));
            assert!(
                (found - frequency).abs() < frequency * 1e-6,
                "{kind} {frequency}"
            );
        }
    }
}

#[test]
fn the_scale_stops_below_half_the_rate() {
    let mut session = tone(&[440.0]);
    let wide = on_track([("maxFrequency", Number(50_000.0))]);
    let _ = session.run("track.spectrogram-settings", &wide);
    let scale = FrequencyScale::of(&session.project.tracks[0]);
    assert_eq!((scale.bottom, scale.top), (0.0, 22_050.0));
}
