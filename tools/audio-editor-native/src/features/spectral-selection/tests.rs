use super::COMMANDS;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;
use std::f64::consts::TAU;

const RATE: u32 = 8000;

/// A session with one second of `tones` (Hz) at a quarter of full scale each, all of it selected.
fn chord(tones: &[f64]) -> Session {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let sample = |at: usize| {
        let time = at as f64 / f64::from(RATE);
        let sum: f64 = tones.iter().map(|hz| (TAU * hz * time).sin()).sum();
        (0.25 * sum) as f32
    };
    let mut track = Track::new(
        "chord",
        RATE,
        vec![(0..RATE as usize).map(sample).collect()],
    );
    track.selected = true;
    session.project.add_track(track);
    session.project.selection.end = 1.0;
    session
}

fn run(session: &mut Session, command: &str, args: &str) -> Result<Json, String> {
    session.run(command, &Json::parse(args).unwrap())
}

/// Selects the frequencies from `low` to `high` Hz.
fn select_band(session: &mut Session, low: u32, high: u32) {
    let args = format!(r#"{{"low":{low},"high":{high}}}"#);
    run(session, "select.frequencies", &args).unwrap();
}

/// The selected frequencies, rounded to whole Hz.
fn band(session: &Session) -> (Option<f64>, Option<f64>) {
    let band = session.project.selection.band;
    (band.low.map(f64::round), band.high.map(f64::round))
}

#[test]
fn an_edge_left_out_stays_and_one_that_passes_the_other_is_refused() {
    let mut session = chord(&[100.0]);
    select_band(&mut session, 50, 200);
    run(&mut session, "select.frequencies", r#"{"high":400}"#).unwrap();
    assert_eq!(band(&session), (Some(50.0), Some(400.0)));
    let passed = run(&mut session, "select.frequencies", r#"{"low":500}"#);
    assert!(passed.is_err());
    for wrong in ["0", "-1", "1e9", "null", "\"\""] {
        let args = format!(r#"{{"low":{wrong}}}"#);
        assert!(run(&mut session, "select.frequencies", &args).is_err());
    }
    assert_eq!(band(&session), (Some(50.0), Some(400.0)));
}

#[test]
fn toggling_clears_the_band_then_selects_it_again() {
    let mut session = chord(&[100.0]);
    select_band(&mut session, 50, 200);
    run(&mut session, "select.spectral-toggle", "null").unwrap();
    assert_eq!(band(&session), (None, None));
    run(&mut session, "select.spectral-toggle", "null").unwrap();
    assert_eq!(band(&session), (Some(50.0), Some(200.0)));
}

#[test]
fn the_band_moves_to_the_next_peak_either_way_keeping_its_width() {
    let mut session = chord(&[100.0, 1000.0, 3000.0]);
    select_band(&mut session, 500, 2000);
    run(&mut session, "select.next-higher-peak", "null").unwrap();
    let center = session.project.selection.band.center().unwrap();
    assert!((center - 3000.0).abs() < 10.0, "{center}");
    assert!((session.project.selection.band.octaves().unwrap() - 2.0).abs() < 1e-9);
    run(&mut session, "select.next-lower-peak", "null").unwrap();
    run(&mut session, "select.next-lower-peak", "null").unwrap();
    let center = session.project.selection.band.center().unwrap();
    assert!((center - 100.0).abs() < 2.0, "{center}");
    let beyond = run(&mut session, "select.next-lower-peak", "null");
    assert!(beyond.is_err());
}

#[test]
fn a_peak_needs_a_band_and_selected_audio() {
    let mut session = chord(&[100.0]);
    assert!(run(&mut session, "select.next-higher-peak", "null").is_err());
    select_band(&mut session, 50, 200);
    session.project.selection.end = 0.0;
    assert!(run(&mut session, "select.next-higher-peak", "null").is_err());
}

#[test]
fn the_toolbar_mode_is_one_of_its_two() {
    let mut session = chord(&[100.0]);
    run(
        &mut session,
        "view.spectral-selection-mode",
        r#"{"mode":"center-width"}"#,
    )
    .unwrap();
    let wrong = run(
        &mut session,
        "view.spectral-selection-mode",
        r#"{"mode":"wide"}"#,
    );
    assert!(wrong.is_err());
    assert_eq!(session.project.spectral_selection_mode, "center-width");
}
