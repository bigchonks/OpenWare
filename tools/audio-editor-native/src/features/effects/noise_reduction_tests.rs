use super::COMMANDS;
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::random::Random;
use crate::shared::signal::{RATE, change, channel, last_step, rms, session, sines};

/// A second of noise peaking at 0.05, with a 440 Hz tone peaking at 0.25 over its second half,
/// as noisy.wav holds; all of it selected.
fn noisy() -> Session {
    let mut random = Random::seeded();
    let tone = sines(&[440.0]);
    let half = tone.len() / 2;
    let samples: Vec<f32> = tone
        .iter()
        .enumerate()
        .map(|(frame, sine)| {
            let noise = 0.05 * random.signed() as f32;
            noise + if frame < half { 0.0 } else { *sine }
        })
        .collect();
    session(&COMMANDS, &samples)
}

/// Runs `command` with the JSON `args`.
fn run(session: &mut Session, command: &str, args: &str) -> Result<Json, String> {
    session.run(command, &Json::parse(args).unwrap_or(Json::Null))
}

/// Takes the noise profile from the first 0.4 s, then selects all again.
fn profiled() -> Session {
    let mut session = noisy();
    session.project.selection.end = 0.4;
    assert_eq!(
        run(&mut session, "effect.get-noise-profile", "{}"),
        Ok(Json::Null)
    );
    session.project.selection.end = 1.0;
    session
}

/// The RMS in dB of the session's audio from `start` to `end` seconds.
fn rms_between(session: &Session, (start, end): (f64, f64)) -> f64 {
    let frames = (start * RATE) as usize..(end * RATE) as usize;
    rms(&channel(session)[frames])
}

const NOISE: (f64, f64) = (0.0, 0.4);
const TONE: (f64, f64) = (0.6, 0.95);

#[test]
fn without_a_noise_profile_it_asks_for_one_and_changes_nothing() {
    let mut session = noisy();
    let before = channel(&session).to_vec();
    let answer = run(&mut session, "effect.noise-reduction", "{}");
    let problem = answer.err().unwrap_or_default();
    assert!(problem.contains("Get Noise Profile"), "{problem}");
    assert_eq!(session.project.problem, Some(problem));
    assert_eq!(channel(&session), before.as_slice());
    assert!(session.project.history.steps.len() <= 1);
}

#[test]
fn getting_a_noise_profile_needs_audio_selected_and_changes_nothing() {
    let mut session = noisy();
    session.project.selection.end = 0.0;
    let answer = run(&mut session, "effect.get-noise-profile", "{}");
    assert!(answer.is_err_and(|problem| problem.starts_with("Select the audio")));
    assert_eq!(session.project.effects.noise_profile, None);
    let session = profiled();
    let profile = session
        .project
        .effects
        .noise_profile
        .as_deref()
        .unwrap_or_default();
    assert_eq!(profile.len(), 1025);
    assert!(session.project.history.steps.len() <= 1);
}

#[test]
fn reducing_lowers_the_noise_and_keeps_the_tone() {
    let mut session = profiled();
    let before = [NOISE, TONE].map(|span| rms_between(&session, span));
    let answer = run(
        &mut session,
        "effect.noise-reduction",
        r#"{"noiseReduction": 12}"#,
    );
    assert_eq!(answer, Ok(Json::Null));
    let after = [NOISE, TONE].map(|span| rms_between(&session, span));
    assert!(before[0] - after[0] >= 9.0, "noise {before:?} -> {after:?}");
    assert!(
        (before[1] - after[1]).abs() < 1.0,
        "tone {before:?} -> {after:?}"
    );
    assert_eq!(last_step(&session), Some("Noise Reduction"));
}

#[test]
fn the_residue_keeps_only_what_reducing_removes() {
    let mut session = profiled();
    let before = channel(&session).to_vec();
    let args = r#"{"noiseReduction": 24, "residue": true}"#;
    assert_eq!(
        run(&mut session, "effect.noise-reduction", args),
        Ok(Json::Null)
    );
    let tone = change(&before, channel(&session), 440.0);
    assert!(tone < -20.0, "the tone changed by {tone} dB");
    let noise = rms_between(&session, NOISE) - rms(&before[..(0.4 * RATE) as usize]);
    assert!(noise.abs() < 2.0, "the noise changed by {noise} dB");
}

#[test]
fn the_dialog_opens_at_the_defaults_and_takes_the_residue_radio() {
    let mut session = profiled();
    let args = r#"{"effect": "effect.noise-reduction", "settings": {"residue": true}}"#;
    let shown = run(&mut session, "effect.settings", args).unwrap_or(Json::Null);
    let value = |arg: &str| shown.get(arg).cloned();
    assert_eq!(value("noiseReduction"), Some(Json::Number(6.0)));
    assert_eq!(value("sensitivity"), Some(Json::Number(6.0)));
    assert_eq!(value("frequencySmoothing"), Some(Json::Number(6.0)));
    assert_eq!(value("residue"), Some(Json::Bool(true)));
}
