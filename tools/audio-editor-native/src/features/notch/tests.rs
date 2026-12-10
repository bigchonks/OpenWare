use super::{COMMANDS, NOTCH};
use crate::shared::json::Json;
use crate::shared::signal::{applied, change, channel, last_step, sines};

#[test]
fn a_notch_at_100_hz_removes_that_component_and_keeps_one_far_away() {
    let chord = sines(&[100.0, 5000.0]);
    let args = Json::object(
        [("frequency", 100.0), ("q", 1.0)].map(|(arg, value)| (arg, Json::Number(value))),
    );
    let (session, answer) = applied(&COMMANDS, &chord, "effect.notch-filter", &args);
    assert_eq!(answer, Ok(Json::Null));
    assert_eq!(last_step(&session), Some("Notch Filter"));
    assert!(change(&chord, channel(&session), 100.0) <= -20.0);
    assert!(change(&chord, channel(&session), 5000.0).abs() < 1.0);
}

#[test]
fn a_higher_q_narrows_the_band_it_removes() {
    let near = sines(&[150.0]);
    let fall = |q: f64| {
        let args = Json::object([("frequency", Json::Number(100.0)), ("q", Json::Number(q))]);
        let (session, _) = applied(&COMMANDS, &near, "effect.notch-filter", &args);
        change(&near, channel(&session), 150.0)
    };
    assert!(fall(0.5) < fall(5.0) - 3.0);
}

#[test]
fn the_dialog_opens_at_60_hz_with_a_q_of_1_and_a_cutoff_beyond_half_the_rate_is_kept_below_it() {
    let defaults = NOTCH.defaults();
    assert_eq!(defaults.get("frequency"), Some(&Json::Number(60.0)));
    assert_eq!(defaults.get("q"), Some(&Json::Number(1.0)));
    assert_eq!(NOTCH.fields[1].label, "Q (higher value reduces width)");
    assert_eq!(NOTCH.group, "EQ and Filters");
    let tone = sines(&[440.0]);
    let args = Json::object([("frequency", Json::Number(30_000.0))]);
    let (session, answer) = applied(&COMMANDS, &tone, "effect.notch-filter", &args);
    assert_eq!(answer, Ok(Json::Null));
    assert!(channel(&session).iter().all(|sample| sample.is_finite()));
}
