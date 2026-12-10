use crate::app::commands;
use crate::model::project::{Clip, Track};
use crate::model::session::Session;
use crate::shared::json::Json;

/// A session of one selected mono track named tone at `rate` Hz holding `samples` in one clip,
/// with `start` to `end` selected.
pub(super) fn tone(rate: u32, samples: Vec<f32>, (start, end): (f64, f64)) -> Session {
    let mut session = Session::new(commands(), None);
    let track = Track::new("tone", rate, vec![samples]);
    session.project.add_track(track);
    session.project.tracks[0].selected = true;
    select(&mut session, start, end);
    session
}

fn select(session: &mut Session, start: f64, end: f64) {
    let selection = &mut session.project.selection;
    (selection.start, selection.end) = (start, end);
}

fn selected(session: &Session) -> (f64, f64) {
    let selection = &session.project.selection;
    (selection.start, selection.end)
}

/// Runs each command, given as its id and its arguments as JSON text, in order.
pub(super) fn run(session: &mut Session, steps: &[(&str, &str)]) {
    for (command, args) in steps {
        let args = Json::parse(args).unwrap_or(Json::Null);
        assert_eq!(session.run(command, &args), Ok(Json::Null), "{command}");
    }
}

/// The clips of the track at `track` as their names, their starts in seconds and their samples.
pub(super) fn clips(session: &Session, track: usize) -> Vec<(&str, f64, &[f32])> {
    let clips = session.project.tracks[track].clips.iter();
    clips.map(parts).collect()
}

fn parts(clip: &Clip) -> (&str, f64, &[f32]) {
    (clip.name.as_str(), clip.start, &clip.channels[0])
}

/// The samples 1 to 10, a second at 10 Hz.
pub(super) fn ramp() -> Vec<f32> {
    (1..=10).map(|sample| sample as f32).collect()
}

#[test]
fn split_at_the_cursor_keeps_the_name_on_both_parts() {
    let mut session = tone(10, ramp(), (0.5, 0.5));
    run(&mut session, &[("clip.split", "null")]);
    let ramp = ramp();
    let expected = [("tone", 0.0, &ramp[..5]), ("tone", 0.5, &ramp[5..])];
    assert_eq!(clips(&session, 0), expected);
}

#[test]
fn split_of_a_named_clip_leaves_the_others() {
    let mut session = tone(10, ramp(), (0.2, 0.7));
    run(&mut session, &[("clip.split", "null")]);
    select(&mut session, 0.4, 0.4);
    run(
        &mut session,
        &[("clip.split", r#"{"track": 0, "clip": 0}"#)],
    );
    let starts: Vec<f64> = clips(&session, 0).iter().map(|clip| clip.1).collect();
    assert_eq!(starts, [0.0, 0.2, 0.7]);
}

#[test]
fn join_fills_the_gaps_with_silence() {
    let mut session = tone(10, ramp(), (0.3, 0.6));
    run(
        &mut session,
        &[("edit.delete-leave-gap", "null"), ("select.all", "null")],
    );
    run(&mut session, &[("clip.join", "null")]);
    let joined = [1.0, 2.0, 3.0, 0.0, 0.0, 0.0, 7.0, 8.0, 9.0, 10.0];
    assert_eq!(clips(&session, 0), [("tone", 0.0, &joined[..])]);
}

#[test]
fn detach_removes_only_runs_of_silence_of_a_hundredth_of_a_second() {
    let mut samples = [vec![0.5; 100], vec![0.0; 200], vec![0.5; 100]].concat();
    samples[50] = 0.0;
    let mut session = tone(1000, samples, (0.0, 0.4));
    run(&mut session, &[("clip.detach-at-silences", "null")]);
    let lengths: Vec<(f64, usize)> = clips(&session, 0)
        .iter()
        .map(|clip| ((clip.1 * 1000.0).round(), clip.2.len()))
        .collect();
    assert_eq!(lengths, [(0.0, 100), (300.0, 100)]);
}

#[test]
fn a_selected_clip_is_renamed_and_its_deletion_leaves_the_next_clip_in_place() {
    let mut session = tone(10, ramp(), (0.3, 0.6));
    run(&mut session, &[("edit.delete-leave-gap", "null")]);
    run(
        &mut session,
        &[("select.clip", r#"{"track": 0, "clip": 1}"#)],
    );
    assert_eq!(selected(&session), (0.6, 1.0));
    run(&mut session, &[("clip.rename", r#"{"name": "Outro"}"#)]);
    run(
        &mut session,
        &[
            ("select.clip", r#"{"track": 0, "clip": 0}"#),
            ("edit.delete", "null"),
        ],
    );
    let ramp = ramp();
    assert_eq!(clips(&session, 0), [("Outro", 0.6, &ramp[6..])]);
}

#[test]
fn split_new_moves_the_selection_to_a_new_track() {
    let mut session = tone(10, ramp(), (0.2, 0.5));
    run(&mut session, &[("clip.split-new", "null")]);
    let ramp = ramp();
    assert_eq!(clips(&session, 1), [("tone", 0.2, &ramp[2..5])]);
    assert_eq!(clips(&session, 0).len(), 2);
}
