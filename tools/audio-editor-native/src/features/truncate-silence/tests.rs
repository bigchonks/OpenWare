use super::{COMMANDS, TRUNCATE_SILENCE};
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;
use crate::shared::signal::{RATE, session};

/// A second of a steady level of 0.5 with silence from `from` to `to` seconds.
fn gapped(from: f64, to: f64) -> Vec<f32> {
    let silent = |frame: usize| (from * RATE..to * RATE).contains(&(frame as f64));
    let sample = |frame| if silent(frame) { 0.0 } else { 0.5 };
    (0..RATE as usize).map(sample).collect()
}

/// The length in seconds of each track's audio after Truncate Silence with `args`.
fn lengths_after(session: &mut Session, args: &[(&str, Json)]) -> Vec<f64> {
    let args = Json::object(args.iter().cloned());
    assert_eq!(
        session.run("effect.truncate-silence", &args),
        Ok(Json::Null)
    );
    let tracks = session.project.tracks.iter();
    tracks
        .map(|track| (track.end() * RATE).round() / RATE)
        .collect()
}

#[test]
fn the_defaults_cut_a_long_silence_to_half_a_second_and_keep_one_clip() {
    let mut session = session(&COMMANDS, &gapped(0.2, 0.9));
    assert_eq!(lengths_after(&mut session, &[]), [0.8]);
    assert_eq!(session.project.tracks[0].clips.len(), 1);
    assert_eq!(session.project.selection.end, 0.8);
    let last = session.project.history.steps.last();
    assert_eq!(
        last.map(|step| step.name.as_str()),
        Some("Truncate Silence")
    );
}

#[test]
fn compressing_keeps_the_shortest_silence_and_a_share_of_the_rest() {
    let mut session = session(&COMMANDS, &gapped(0.2, 0.9));
    let args = [
        ("action", Json::from("compress")),
        ("compressTo", Json::Number(50.0)),
    ];
    assert_eq!(lengths_after(&mut session, &args), [0.9]);
}

#[test]
fn silence_shorter_than_the_duration_and_audio_above_the_threshold_stay() {
    let mut short = session(&COMMANDS, &gapped(0.2, 0.6));
    assert_eq!(lengths_after(&mut short, &[]), [1.0]);
    let args = [
        ("threshold", Json::Number(-80.0)),
        ("duration", Json::Number(0.3)),
    ];
    let quiet: Vec<f32> = gapped(0.2, 0.9)
        .iter()
        .map(|sample| sample * 1e-3)
        .collect();
    let mut low = session(&COMMANDS, &quiet);
    assert_eq!(lengths_after(&mut low, &args), [0.8]);
}

#[test]
fn tracks_lose_only_their_common_silence_unless_truncated_independently() {
    let two = |session: &mut Session| {
        let mut other = Track::new("other", RATE as u32, vec![gapped(0.3, 1.0)]);
        other.selected = true;
        session.project.tracks.push(other);
    };
    let mut together = session(&COMMANDS, &gapped(0.1, 0.8));
    two(&mut together);
    let short = [("truncateTo", Json::Number(0.1))];
    assert_eq!(lengths_after(&mut together, &short), [0.6, 0.6]);
    let mut apart = session(&COMMANDS, &gapped(0.1, 0.8));
    two(&mut apart);
    let alone = [
        short[0].clone(),
        ("truncateTracksIndependently", Json::Bool(true)),
    ];
    assert_eq!(lengths_after(&mut apart, &alone), [0.4, 0.4]);
    assert_eq!(apart.project.selection.end, 0.4);
}

#[test]
fn each_action_enables_only_its_own_setting() {
    let defaults = TRUNCATE_SILENCE.defaults();
    let enables = TRUNCATE_SILENCE.enables;
    assert!(enables(&defaults, "truncateTo") && !enables(&defaults, "compressTo"));
    let compress = Json::object([("action", Json::from("compress"))]);
    assert!(!enables(&compress, "truncateTo") && enables(&compress, "compressTo"));
    assert!(enables(&defaults, "threshold"));
    assert_eq!(defaults.get("threshold"), Some(&Json::Number(-20.0)));
    assert_eq!(TRUNCATE_SILENCE.group, "Special");
}
