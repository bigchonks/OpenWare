use super::{COMMANDS, NOISE};
use crate::shared::json::Json;
use crate::shared::signal::{applied, channel, last_step, peak, rms, sines};

/// A second of the noise `kind` names at Amplitude 0.5, generated over a selected second.
fn noise(kind: &str) -> Vec<f32> {
    let args = Json::object([("noiseType", kind.into()), ("amplitude", Json::Number(0.5))]);
    let (session, answer) = applied(&COMMANDS, &sines(&[440.0]), "generate.noise", &args);
    assert_eq!(answer, Ok(Json::Null));
    assert_eq!(last_step(&session), Some("Noise"));
    channel(&session).to_vec()
}

/// How the level of the steps between samples compares with the level of the samples, in dB:
/// about 3 dB for white noise, and lower the more the noise leans to low frequencies.
fn tilt(samples: &[f32]) -> f64 {
    let steps: Vec<f32> = samples.windows(2).map(|pair| pair[1] - pair[0]).collect();
    rms(&steps) - rms(samples)
}

#[test]
fn the_dialog_offers_white_pink_and_brownian_noise() {
    let labels: Vec<&str> = NOISE.fields.iter().map(|field| field.label).collect();
    assert_eq!(labels, ["Noise type", "Amplitude (0-1)", "Duration"]);
    let expected = r#"{"noiseType":"white","amplitude":0.8,"duration":0}"#;
    assert_eq!(
        NOISE.defaults(),
        Json::parse(expected).unwrap_or(Json::Null)
    );
}

#[test]
fn white_noise_peaks_at_its_amplitude_and_spreads_evenly() {
    let white = noise("white");
    assert_eq!((white.len(), peak(&white)), (44_100, 0.5));
    let even = 20.0 * (0.5 / 3.0_f64.sqrt()).log10();
    assert!((rms(&white) - even).abs() < 0.3, "{}", rms(&white));
    assert!((tilt(&white) - 3.0).abs() < 0.5);
    assert_ne!(white, noise("white"));
}

#[test]
fn pink_and_brownian_noise_lean_to_low_frequencies() {
    let (pink, brown) = (noise("pink"), noise("brownian"));
    assert_eq!((peak(&pink), peak(&brown)), (0.5, 0.5));
    assert!(tilt(&pink) < -3.5, "{}", tilt(&pink));
    assert!(tilt(&brown) < -12.0, "{}", tilt(&brown));
}
