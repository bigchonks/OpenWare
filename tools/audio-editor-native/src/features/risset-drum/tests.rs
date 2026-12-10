use super::{COMMANDS, RISSET_DRUM};
use crate::model::project::Project;
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::signal::{peak, rms};

#[test]
fn duration_follows_decay() {
    let duration = |typed: &str| {
        let typed = Json::parse(typed).unwrap_or(Json::Null);
        let settings = RISSET_DRUM.settings(&Project::default(), None, &typed);
        settings.get("duration").and_then(Json::as_f64)
    };
    assert_eq!(duration("{}"), Some(2.0));
    assert_eq!(duration(r#"{"decay": 0.5}"#), Some(0.5));
    let labels: Vec<&str> = RISSET_DRUM.fields.iter().map(|field| field.label).collect();
    assert_eq!(labels[1], "Decay (seconds)");
}

#[test]
fn the_drum_peaks_at_its_amplitude_and_dies_away_over_its_decay() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    assert_eq!(
        session.run("generate.risset-drum", &Json::Null),
        Ok(Json::Null)
    );
    let track = &session.project.tracks[0];
    assert_eq!((track.name.as_str(), track.end()), ("Risset Drum", 2.0));
    let drum = &track.clips[0].channels[0];
    assert!((peak(drum) - 0.8).abs() < 1e-6);
    let tenth = drum.len() / 10;
    let fall = rms(&drum[..tenth]) - rms(&drum[drum.len() - tenth..]);
    assert!(fall > 40.0, "{fall}");
}
