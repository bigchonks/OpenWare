use super::{COMMANDS, titled};
use crate::model::{band::Band, project::Track, session::Session};
use crate::shared::json::Json;
use std::f64::consts::TAU;

const RATE: u32 = 8000;

/// The sample at `at` of 100 Hz and 2000 Hz at a quarter of full scale each.
fn chord_sample(at: usize) -> f32 {
    let time = at as f64 / f64::from(RATE);
    let sum = (TAU * 100.0 * time).sin() + (TAU * 2000.0 * time).sin();
    (0.25 * sum) as f32
}

/// One second of the chord, all of it selected, with the frequencies `band` selected.
fn chord(band: Band) -> Session {
    let audio = vec![(0..RATE as usize).map(chord_sample).collect()];
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let mut track = Track::new("chord", RATE, audio);
    track.selected = true;
    session.project.add_track(track);
    session.project.selection.end = 1.0;
    session.project.selection.band = band;
    session
}

fn band(low: f64, high: f64) -> Band {
    Band {
        low: Some(low),
        high: Some(high),
    }
}

/// The level in dB of `hz` in the middle half of the first track's audio, as a sine of that
/// frequency at full scale reads 0 dB.
fn level(session: &Session, hz: f64) -> f64 {
    let samples = &session.project.tracks[0].clips[0].channels[0];
    let middle = &samples[samples.len() / 4..samples.len() * 3 / 4];
    let (mut real, mut imaginary) = (0.0, 0.0);
    for (at, sample) in middle.iter().enumerate() {
        let angle = TAU * hz * at as f64 / f64::from(RATE);
        real += f64::from(*sample) * angle.cos();
        imaginary += f64::from(*sample) * angle.sin();
    }
    let amplitude = 2.0 * real.hypot(imaginary) / middle.len() as f64;
    20.0 * amplitude.max(1e-12).log10()
}

/// How much `command` with `args` changes the 100 Hz and the 2000 Hz parts of the chord whose
/// frequencies `band` are selected, in dB.
fn changes(band: Band, command: &str, args: &str) -> (f64, f64) {
    let mut session = chord(band);
    let before = (level(&session, 100.0), level(&session, 2000.0));
    session.run(command, &Json::parse(args).unwrap()).unwrap();
    let after = (level(&session, 100.0), level(&session, 2000.0));
    (after.0 - before.0, after.1 - before.1)
}

#[test]
fn spectral_delete_removes_the_band_and_leaves_the_rest() {
    let (low, high) = changes(band(50.0, 200.0), "effect.spectral-delete", "null");
    assert!(low < -40.0, "{low}");
    assert!(high.abs() < 0.1, "{high}");
}

#[test]
fn the_multi_tool_notches_a_band_and_cuts_beyond_a_single_edge() {
    let (low, high) = changes(band(50.0, 200.0), "effect.spectral-multi-tool", "null");
    assert!(low < -40.0 && high.abs() < 0.5, "{low} {high}");
    let above = Band {
        low: Some(1000.0),
        high: None,
    };
    let (low, high) = changes(above, "effect.spectral-multi-tool", "null");
    assert!(low < -40.0 && high.abs() < 0.5, "{low} {high}");
}

#[test]
fn the_parametric_eq_changes_the_band_by_its_gain() {
    let (low, high) = changes(
        band(50.0, 200.0),
        "effect.spectral-parametric-eq",
        r#"{"gain":-12}"#,
    );
    assert!((low + 12.0).abs() < 1.0, "{low}");
    assert!(high.abs() < 0.5, "{high}");
}

#[test]
fn the_shelves_change_what_lies_beyond_the_edges() {
    let (low, high) = changes(
        band(500.0, 1000.0),
        "effect.spectral-shelves",
        r#"{"gain":-12}"#,
    );
    assert!(low < -10.0 && high < -10.0, "{low} {high}");
}

#[test]
fn without_selected_frequencies_each_tool_asks_for_them_and_changes_nothing() {
    for (command, args) in [
        ("effect.spectral-delete", "null"),
        ("effect.spectral-multi-tool", "null"),
        ("effect.spectral-parametric-eq", r#"{"gain":-12}"#),
        ("effect.spectral-shelves", r#"{"gain":6}"#),
    ] {
        let mut session = chord(Band::default());
        let before = session.project.tracks.clone();
        let problem = session
            .run(command, &Json::parse(args).unwrap())
            .unwrap_err();
        assert_eq!(titled(&problem), Some("Spectral Tools"));
        assert_eq!(session.project.tracks, before);
    }
    let mut one_edge = chord(Band {
        low: Some(100.0),
        high: None,
    });
    let eq = one_edge.run("effect.spectral-parametric-eq", &Json::Null);
    assert!(eq.is_err());
}
