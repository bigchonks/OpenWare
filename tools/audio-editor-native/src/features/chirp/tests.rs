use super::{CHIRP, COMMANDS, between};
use crate::shared::json::Json;
use crate::shared::signal::{applied, channel, frequency, last_step, rms, sines};

/// The first and last tenths of the chirp generated with `args` over a selected second.
fn tenths(args: &str) -> (Vec<f32>, Vec<f32>) {
    let args = Json::parse(args).unwrap_or(Json::Null);
    let (session, answer) = applied(&COMMANDS, &sines(&[100.0]), "generate.chirp", &args);
    assert_eq!(
        (answer, last_step(&session)),
        (Ok(Json::Null), Some("Chirp"))
    );
    let samples = channel(&session);
    let tenth = samples.len() / 10;
    let last = samples[samples.len() - tenth..].to_vec();
    (samples[..tenth].to_vec(), last)
}

#[test]
fn the_dialog_sweeps_from_440_hz_to_1320_hz_and_from_0_8_to_0_1() {
    let labels: Vec<&str> = CHIRP.fields.iter().map(|field| field.label).collect();
    let expected = [
        "Waveform",
        "Frequency (Hz) start",
        "Frequency (Hz) end",
        "Amplitude (0-1) start",
        "Amplitude (0-1) end",
        "Interpolation",
        "Duration",
    ];
    assert_eq!(labels, expected);
    let defaults = CHIRP.defaults();
    let number = |arg| defaults.get(arg).and_then(Json::as_f64);
    assert_eq!(number("frequencyStart"), Some(440.0));
    assert_eq!(number("amplitudeEnd"), Some(0.1));
}

#[test]
fn the_default_chirp_rises_in_frequency_and_falls_in_level() {
    let (first, last) = tenths("{}");
    assert!(
        (frequency(&first) - 484.0).abs() < 10.0,
        "{}",
        frequency(&first)
    );
    assert!(
        (frequency(&last) - 1276.0).abs() < 15.0,
        "{}",
        frequency(&last)
    );
    assert!(rms(&first) - rms(&last) > 10.0);
}

#[test]
fn a_logarithmic_sweep_moves_by_equal_ratios() {
    assert!((between((440.0, 1320.0), 0.5, true) - (440.0_f64 * 1320.0).sqrt()).abs() < 1e-9);
    assert_eq!(between((440.0, 1320.0), 0.5, false), 880.0);
    assert_eq!(between((0.0, 1.0), 0.25, true), 0.25);
    let (first, last) = tenths(r#"{"interpolation": "logarithmic", "waveform": "square"}"#);
    assert!(frequency(&first) < 480.0 && frequency(&last) > 1200.0);
}
