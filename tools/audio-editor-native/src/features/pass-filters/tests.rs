use super::{COMMANDS, HIGH_PASS, LOW_PASS};
use crate::shared::filter::{Pass, butterworth, filter};
use crate::shared::json::Json;
use crate::shared::signal::{RATE, applied, change, channel, last_step, sines};

/// The level in dB of the root mean square of `samples`.
fn rms(samples: &[f32]) -> f64 {
    let power = samples.iter().map(|sample| f64::from(sample * sample));
    10.0 * (power.sum::<f64>() / samples.len() as f64).log10()
}

/// The one channel a track holding `samples` holds after `command` with the numbers `args` has
/// filtered all of it, checking the step it made is named `step`.
fn after(samples: &[f32], command: &str, args: &[(&str, f64)], step: &str) -> Vec<f32> {
    let args = Json::object(args.iter().map(|(arg, value)| (*arg, Json::Number(*value))));
    let (session, answer) = applied(&COMMANDS, samples, command, &args);
    assert_eq!(answer, Ok(Json::Null));
    assert_eq!(last_step(&session), Some(step));
    channel(&session).to_vec()
}

#[test]
fn a_twelve_db_high_pass_cuts_far_below_the_cutoff_and_keeps_what_lies_far_above() {
    let chord = sines(&[100.0, 5000.0]);
    let args = [("frequency", 1000.0), ("rollOff", 12.0)];
    let audio = after(&chord, "effect.high-pass", &args, "High-Pass Filter");
    assert!(change(&chord, &audio, 100.0) <= -30.0);
    assert!(change(&chord, &audio, 5000.0).abs() < 1.0);
}

#[test]
fn a_twelve_db_low_pass_cuts_far_above_the_cutoff_and_keeps_what_lies_far_below() {
    let chord = sines(&[100.0, 5000.0]);
    let args = [("frequency", 1000.0), ("rollOff", 12.0)];
    let audio = after(&chord, "effect.low-pass", &args, "Low-Pass Filter");
    assert!(change(&chord, &audio, 5000.0) <= -20.0);
    assert!(change(&chord, &audio, 100.0).abs() < 1.0);
}

#[test]
fn the_default_six_db_roll_off_cuts_a_tone_three_octaves_below_by_about_twenty_db() {
    let tone = sines(&[440.0]);
    let args = [("frequency", 4000.0)];
    let audio = after(&tone, "effect.high-pass", &args, "High-Pass Filter");
    let fall = rms(&tone) - rms(&audio);
    assert!((18.0..=25.0).contains(&fall), "fall {fall}");
}

#[test]
fn both_dialogs_open_at_1000_hz_and_6_db_and_offer_five_roll_offs() {
    for effect in [&HIGH_PASS, &LOW_PASS] {
        let defaults = effect.defaults();
        assert_eq!(defaults.get("frequency"), Some(&Json::Number(1000.0)));
        assert_eq!(defaults.get("rollOff"), Some(&Json::Number(6.0)));
        assert_eq!(effect.group, "EQ and Filters");
        let roll_off = &effect.fields[1];
        assert_eq!(roll_off.label, "Roll-off (dB per octave)");
        assert_eq!(roll_off.option_index(&Json::Number(48.0)), Some(4));
        assert_eq!(roll_off.accepts(&Json::Number(13.0)), None);
    }
    assert_eq!(HIGH_PASS.name, "High-Pass Filter");
    assert_eq!(LOW_PASS.name, "Low-Pass Filter");
}

#[test]
fn a_cutoff_at_half_the_rate_or_above_is_refused_and_changes_nothing() {
    let tone = sines(&[440.0]);
    let args = Json::object([("frequency", Json::Number(22_050.0))]);
    let (session, answer) = applied(&COMMANDS, &tone, "effect.low-pass", &args);
    let reason = "Frequency (Hz) must be below half the track's rate, 22050 Hz.";
    assert_eq!(answer, Err(reason.to_string()));
    assert_eq!(channel(&session), tone);
}

#[test]
fn a_butterworth_filter_has_a_section_per_two_orders_and_passes_its_band_unchanged() {
    assert_eq!(butterworth(Pass::Low, 4, 1000.0, RATE).len(), 2);
    assert_eq!(butterworth(Pass::High, 3, 1000.0, RATE).len(), 2);
    let mut level = vec![0.5f32; 4410];
    filter(&butterworth(Pass::Low, 8, 1000.0, RATE), &mut level);
    assert!((level[4409] - 0.5).abs() < 1e-4);
}
