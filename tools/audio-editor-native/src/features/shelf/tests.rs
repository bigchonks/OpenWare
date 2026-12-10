use super::{COMMANDS, SHELF};
use crate::shared::json::Json;
use crate::shared::signal::{applied, change, channel, last_step, sines};

/// How the 100 Hz and 5,000 Hz components of a chord change, in dB, when Shelf Filter runs on
/// all of it with `args`.
fn shelved(args: &Json) -> (f64, f64) {
    let chord = sines(&[100.0, 5000.0]);
    let (session, answer) = applied(&COMMANDS, &chord, "effect.shelf-filter", args);
    assert_eq!(answer, Ok(Json::Null));
    assert_eq!(last_step(&session), Some("Shelf Filter"));
    let audio = channel(&session);
    (change(&chord, audio, 100.0), change(&chord, audio, 5000.0))
}

#[test]
fn the_default_low_shelf_lowers_the_bass_by_6_db_and_leaves_the_treble() {
    let (bass, treble) = shelved(&Json::Null);
    assert!((-6.5..=-5.5).contains(&bass), "bass {bass}");
    assert!(treble.abs() < 0.5, "treble {treble}");
}

#[test]
fn a_high_shelf_lowers_the_treble_and_leaves_the_bass() {
    let (bass, treble) = shelved(&Json::object([("filterType", "high-shelf".into())]));
    assert!((-6.5..=-5.5).contains(&treble), "treble {treble}");
    assert!(bass.abs() < 0.5, "bass {bass}");
}

#[test]
fn a_positive_amount_raises_the_shelf() {
    let (bass, _) = shelved(&Json::object([("amount", Json::Number(12.0))]));
    assert!((11.0..=12.5).contains(&bass), "bass {bass}");
}

#[test]
fn the_dialog_opens_on_a_low_shelf_at_1000_hz_lowering_by_6_db() {
    let defaults = SHELF.defaults();
    assert_eq!(defaults.get("filterType"), Some(&Json::from("low-shelf")));
    assert_eq!(defaults.get("frequency"), Some(&Json::Number(1000.0)));
    assert_eq!(defaults.get("amount"), Some(&Json::Number(-6.0)));
    assert_eq!(SHELF.fields[0].accepts(&Json::from("band")), None);
    assert!(SHELF.fields[1].slider && SHELF.fields[2].slider);
}
