use super::COMMANDS;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::model::transport::State;
use crate::shared::json::Json;

/// A session of one selected track of a second at 100 Hz peaking at 0.5, all of it selected.
fn half_scale() -> Session {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let samples = (0..100).map(|frame| [0.5, -0.25][frame % 2]).collect();
    let mut track = Track::new("tone", 100, vec![samples]);
    track.selected = true;
    session.project.tracks.push(track);
    session.project.selection.end = 1.0;
    session
}

/// Runs `command` with the JSON `args`.
fn effect(session: &mut Session, command: &str, args: &str) -> Result<Json, String> {
    session.run(command, &Json::parse(args).unwrap_or(Json::Null))
}

/// The track's peak in dB.
fn peak_db(session: &Session) -> f64 {
    let samples = session.project.tracks[0].clips[0].channels[0].iter();
    let peak = samples.fold(0.0_f32, |peak, sample| peak.max(sample.abs()));
    20.0 * f64::from(peak).log10()
}

/// The setting `arg` of what effect.settings resolves with for these args.
fn shown(session: &mut Session, args: &str, arg: &str) -> f64 {
    let settings = effect(session, "effect.settings", args).unwrap_or(Json::Null);
    settings.get(arg).and_then(Json::as_f64).unwrap_or(f64::NAN)
}

fn near(actual: f64, expected: f64) -> bool {
    (actual - expected).abs() < 0.01
}

#[test]
fn amplify_changes_the_level_by_the_gain_as_one_step() {
    let mut session = half_scale();
    assert_eq!(
        effect(&mut session, "effect.amplify", r#"{"amplification": 6}"#),
        Ok(Json::Null)
    );
    assert!(near(peak_db(&session), -0.02), "{}", peak_db(&session));
    let steps = &session.project.history.steps;
    assert_eq!(steps.last().map(|step| step.name.as_str()), Some("Amplify"));
}

#[test]
fn the_dialog_opens_at_the_gain_to_0_db_and_keeps_both_fields_in_step() {
    let mut session = half_scale();
    let opening = r#"{"effect": "effect.amplify"}"#;
    assert!(near(shown(&mut session, opening, "amplification"), 6.02));
    assert!(near(shown(&mut session, opening, "newPeakAmplitude"), 0.0));
    let typed = r#"{"effect": "effect.amplify", "settings": {"newPeakAmplitude": -12}}"#;
    assert!(near(shown(&mut session, typed, "amplification"), -5.98));
}

#[test]
fn a_gain_that_clips_is_refused_until_clipping_is_allowed() {
    let mut session = half_scale();
    assert!(effect(&mut session, "effect.amplify", r#"{"amplification": 10}"#).is_err());
    assert!(near(peak_db(&session), -6.02));
    let allowed = r#"{"amplification": 10, "allowClipping": true}"#;
    assert_eq!(
        effect(&mut session, "effect.amplify", allowed),
        Ok(Json::Null)
    );
    assert!(near(peak_db(&session), 3.98));
}

#[test]
fn without_audio_selected_the_effect_asks_for_some() {
    let mut session = half_scale();
    session.project.selection.end = 0.0;
    let problem = effect(&mut session, "effect.amplify", "{}")
        .err()
        .unwrap_or_default();
    assert!(
        problem.contains("Amplify") && problem.contains("Ctrl + A"),
        "{problem}"
    );
    assert!(near(peak_db(&session), -6.02));
}

#[test]
fn repeat_last_effect_applies_it_again_once_there_is_one() {
    let mut session = half_scale();
    let disabled = |session: &Session| session.state().get("disabled").cloned();
    let repeat = Json::from("effect.repeat-last");
    assert!(disabled(&session).is_some_and(|ids| ids.as_array().contains(&repeat)));
    assert!(effect(&mut session, "effect.amplify", r#"{"amplification": -6}"#).is_ok());
    assert!(effect(&mut session, "effect.repeat-last", "null").is_ok());
    assert!(near(peak_db(&session), -18.02), "{}", peak_db(&session));
    let last = session.state().get("lastEffect").cloned();
    assert_eq!(last, Some(Json::from("Amplify")));
    assert!(disabled(&session).is_some_and(|ids| !ids.as_array().contains(&repeat)));
}

#[test]
fn a_saved_preset_sets_the_dialog_when_chosen() {
    let mut session = half_scale();
    let save =
        r#"{"effect": "effect.amplify", "name": "Quieter", "settings": {"amplification": -6}}"#;
    assert_eq!(
        effect(&mut session, "effect.save-preset", save),
        Ok(Json::Null)
    );
    let chosen = r#"{"effect": "effect.amplify", "preset": "Quieter"}"#;
    assert!(near(shown(&mut session, chosen, "amplification"), -6.0));
    assert!(near(
        shown(&mut session, chosen, "newPeakAmplitude"),
        -12.02
    ));
    let unknown = r#"{"effect": "effect.amplify", "preset": "Louder"}"#;
    assert!(effect(&mut session, "effect.settings", unknown).is_err());
}

#[test]
fn preview_plays_the_selection_and_changes_nothing() {
    let mut session = half_scale();
    let preview = r#"{"amplification": -6, "preview": true}"#;
    assert_eq!(
        effect(&mut session, "effect.amplify", preview),
        Ok(Json::Null)
    );
    let transport = session.project.transport;
    assert_eq!((transport.state, transport.end), (State::Playing, 1.0));
    assert!(near(peak_db(&session), -6.02));
    assert_eq!(session.project.history.steps.len(), 1);
}
