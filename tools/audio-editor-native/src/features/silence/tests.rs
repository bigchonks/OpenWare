use super::{COMMANDS, SILENCE};
use crate::shared::json::Json;
use crate::shared::signal::{RATE, channel, last_step, session, sines};

/// The track's one channel after Silence was generated with `args` over `start` to `end` of a
/// second of a 440 Hz sine, checking it stays one clip.
fn silenced(start: f64, end: f64, args: Json) -> Vec<f32> {
    let mut session = session(&COMMANDS, &sines(&[440.0]));
    (
        session.project.selection.start,
        session.project.selection.end,
    ) = (start, end);
    assert_eq!(session.run("generate.silence", &args), Ok(Json::Null));
    assert_eq!(session.project.tracks[0].clips.len(), 1);
    assert_eq!(last_step(&session), Some("Silence"));
    channel(&session).to_vec()
}

#[test]
fn its_dialog_has_only_duration() {
    let labels: Vec<&str> = SILENCE.fields.iter().map(|field| field.label).collect();
    assert_eq!(labels, ["Duration"]);
}

#[test]
fn silence_replaces_the_selected_audio() {
    let samples = silenced(0.25, 0.75, Json::Null);
    let quarter = RATE as usize / 4;
    assert_eq!(samples.len(), RATE as usize);
    assert!(
        samples[quarter..3 * quarter]
            .iter()
            .all(|sample| *sample == 0.0)
    );
    assert!(samples[..quarter].iter().any(|sample| *sample != 0.0));
    assert!(samples[3 * quarter..].iter().any(|sample| *sample != 0.0));
}

#[test]
fn silence_goes_in_at_the_cursor_moving_the_rest_right() {
    let samples = silenced(0.5, 0.5, Json::object([("duration", Json::Number(2.0))]));
    let half = RATE as usize / 2;
    assert_eq!(samples.len(), 3 * RATE as usize);
    assert!(samples[half..5 * half].iter().all(|sample| *sample == 0.0));
    assert_eq!(samples[5 * half..], sines(&[440.0])[half..]);
}
