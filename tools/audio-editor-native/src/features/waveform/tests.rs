use super::{COMMANDS, Column, columns};
use crate::model::project::{Clip, Track, View};
use crate::model::session::Session;
use crate::shared::json::Json;

/// What a track at 8 Hz draws across the first `seconds` of the timeline in `width` columns.
fn drawn(channels: Vec<Vec<f32>>, seconds: f64, width: f64) -> Vec<Vec<Column>> {
    let view = View {
        start: 0.0,
        end: seconds,
        width,
        height: 100.0,
        ..View::default()
    };
    columns(&Track::new("track", 8, channels), &view)
}

#[test]
fn each_column_holds_the_lowest_and_highest_sample_under_it() {
    let ramp = (0..8).map(|index| index as f32 / 8.0 - 0.5).collect();
    let columns = [(-0.5, -0.375), (-0.25, -0.125), (0.0, 0.125), (0.25, 0.375)];
    assert_eq!(drawn(vec![ramp], 1.0, 4.0), [columns.map(Some)]);
}

#[test]
fn a_stereo_track_draws_a_row_per_channel_left_first() {
    let rows = drawn(vec![vec![0.5; 8], vec![0.0; 8]], 1.0, 2.0);
    assert_eq!(rows, [[Some((0.5, 0.5)); 2], [Some((0.0, 0.0)); 2]]);
}

#[test]
fn columns_where_no_clip_is_are_empty() {
    let mut track = Track::new("gap", 8, vec![vec![0.5; 4]]);
    let channels = vec![vec![-0.5; 4]];
    track.clips.push(Clip::new("gap".into(), 1.5, channels));
    let view = View {
        start: 0.0,
        end: 2.0,
        width: 4.0,
        height: 100.0,
        ..View::default()
    };
    let gap = [Some((0.5, 0.5)), None, None, Some((-0.5, -0.5))];
    assert_eq!(columns(&track, &view), [gap]);
}

#[test]
fn track_waveform_gives_each_column_as_a_pair_or_null() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    session
        .project
        .add_track(Track::new("tone", 8, vec![vec![0.25; 8]]));
    session.project.view.end = 2.0;
    session.project.view.width = 2.0;
    let drawn = session.run(
        "track.waveform",
        &Json::object([("track", Json::Number(0.0))]),
    );
    let expected = r#"{"channels":[[[0.25,0.25],null]],"clipped":[[false,false]]}"#;
    assert_eq!(drawn.unwrap().to_string(), expected);
}

#[test]
fn the_waveform_of_a_missing_track_is_a_problem() {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let problem = session.run(
        "track.waveform",
        &Json::object([("track", Json::Number(3.0))]),
    );
    assert_eq!(problem, Err("There is no such track.".to_string()));
    assert!(session.project.problem.is_some());
}
