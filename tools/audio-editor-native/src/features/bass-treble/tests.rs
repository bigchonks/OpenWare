use super::{BASS_TREBLE, COMMANDS};
use crate::model::project::Project;
use crate::shared::json::Json;
use crate::shared::signal::{applied, change, channel, last_step, sines};

/// How the 100 Hz and 5,000 Hz components of a chord change, in dB, when Bass and Treble runs
/// on all of it with `args` given as numbers.
fn toned(args: &[(&str, f64)]) -> (f64, f64) {
    let chord = sines(&[100.0, 5000.0]);
    let args = Json::object(args.iter().map(|(arg, value)| (*arg, Json::Number(*value))));
    let (session, answer) = applied(&COMMANDS, &chord, "effect.bass-treble", &args);
    assert_eq!(answer, Ok(Json::Null));
    assert_eq!(last_step(&session), Some("Bass and Treble"));
    let audio = channel(&session);
    (change(&chord, audio, 100.0), change(&chord, audio, 5000.0))
}

#[test]
fn raising_the_bass_raises_100_hz_and_leaves_5000_hz() {
    let (bass, treble) = toned(&[("bass", 6.0)]);
    assert!((4.5..=6.5).contains(&bass), "bass {bass}");
    assert!(treble.abs() < 1.0, "treble {treble}");
}

#[test]
fn raising_the_treble_raises_5000_hz_and_leaves_100_hz() {
    let (bass, treble) = toned(&[("treble", 6.0)]);
    assert!((4.0..=6.5).contains(&treble), "treble {treble}");
    assert!(bass.abs() < 1.0, "bass {bass}");
}

#[test]
fn volume_changes_everything_by_its_gain() {
    let (bass, treble) = toned(&[("volume", -6.0)]);
    assert!((bass + 6.0).abs() < 0.1 && (treble + 6.0).abs() < 0.1);
}

#[test]
fn while_linked_volume_falls_by_half_a_raise_and_rises_by_a_quarter_of_a_cut() {
    let project = Project::default();
    let typed = |values: Json| BASS_TREBLE.settings(&project, None, &values);
    let linked = |bass: f64, treble: f64| {
        let values = Json::object([
            ("linkVolumeControlToToneControls", Json::Bool(true)),
            ("bass", Json::Number(bass)),
            ("treble", Json::Number(treble)),
        ]);
        typed(values).get("volume").and_then(Json::as_f64)
    };
    assert_eq!(linked(6.0, -8.0), Some(-1.0));
    let unlinked = typed(Json::object([("bass", Json::Number(6.0))]));
    assert_eq!(unlinked.get("volume"), Some(&Json::Number(0.0)));
}

#[test]
fn the_dialog_opens_flat_and_unlinked_with_a_slider_beside_each_spinbutton() {
    let defaults = BASS_TREBLE.defaults();
    for arg in ["bass", "treble", "volume"] {
        assert_eq!(defaults.get(arg), Some(&Json::Number(0.0)));
    }
    let link = defaults.get("linkVolumeControlToToneControls");
    assert_eq!(link, Some(&Json::Bool(false)));
    assert!(BASS_TREBLE.fields[..3].iter().all(|field| field.slider));
    assert_eq!(
        BASS_TREBLE.fields[3].label,
        "Link Volume control to Tone controls"
    );
}
