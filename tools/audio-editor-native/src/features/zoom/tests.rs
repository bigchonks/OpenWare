use super::COMMANDS;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// A viewer of tracks of silence at 100 Hz, one per length in seconds, fitted to a track area
/// 600 pixels wide and 400 high.
fn viewer(lengths: &[usize]) -> Session {
    let mut viewer = Session::new(COMMANDS.to_vec(), None);
    for seconds in lengths {
        let track = Track::new("silence", 100, vec![vec![0.0; seconds * 100]]);
        viewer.project.add_track(track);
    }
    (viewer.project.view.width, viewer.project.view.height) = (600.0, 400.0);
    viewer
}

/// Runs each command, with its arguments written as JSON after a space when it takes any.
fn zoom(viewer: &mut Session, commands: &[&str]) {
    for command in commands {
        let (id, args) = command.split_once(' ').unwrap_or((command, "null"));
        viewer.run(id, &Json::parse(args).unwrap()).unwrap();
    }
}

/// What the Timeline reads, to the millisecond.
fn shown(viewer: &Session) -> (i64, i64) {
    let millis = |time: f64| (time * 1000.0).round() as i64;
    (
        millis(viewer.project.view.start),
        millis(viewer.project.view.end),
    )
}

#[test]
fn zooming_in_halves_the_time_shown_about_the_cursor_and_out_doubles_it() {
    let mut viewer = viewer(&[3]);
    zoom(&mut viewer, &["view.zoom-in", "view.zoom-in"]);
    assert_eq!(shown(&viewer), (0, 750));
    (viewer.project.selection.start, viewer.project.selection.end) = (0.5, 0.5);
    zoom(&mut viewer, &["view.zoom-in"]);
    assert_eq!(shown(&viewer), (313, 688));
    zoom(&mut viewer, &["view.zoom-out", "view.fit-width"]);
    assert_eq!(shown(&viewer), (0, 3000));
}

#[test]
fn the_selection_fills_the_width_and_the_presets_set_the_pixels_per_second() {
    let mut viewer = viewer(&[3]);
    (viewer.project.selection.start, viewer.project.selection.end) = (1.0, 2.5);
    zoom(&mut viewer, &["view.zoom-selection"]);
    assert_eq!(shown(&viewer), (1000, 2500));
    let per_second = |viewer: &Session| {
        let view = viewer.project.view;
        (view.width / (view.end - view.start)).round()
    };
    zoom(&mut viewer, &["view.zoom-normal"]);
    assert_eq!(per_second(&viewer), 86.0);
    zoom(&mut viewer, &["view.zoom-toggle"]);
    assert_eq!(per_second(&viewer), 400.0);
    zoom(&mut viewer, &["view.zoom-toggle"]);
    assert_eq!(per_second(&viewer), 86.0);
}

#[test]
fn the_wheel_zooms_about_the_time_under_the_pointer() {
    let mut viewer = viewer(&[3]);
    zoom(
        &mut viewer,
        &[r#"view.zoom-about {"time": 2.4, "steps": 1}"#],
    );
    assert_eq!(shown(&viewer), (1200, 2700));
    zoom(
        &mut viewer,
        &[r#"view.zoom-about {"time": 2.4, "steps": -2}"#],
    );
    assert_eq!(shown(&viewer), (0, 6000));
}

#[test]
fn tracks_collapse_to_a_thin_row_and_expand_to_their_former_height() {
    let mut viewer = viewer(&[1, 2]);
    let heights = |viewer: &Session| {
        let tracks = viewer.project.tracks.iter();
        tracks.map(|track| track.shown_height()).collect::<Vec<_>>()
    };
    zoom(&mut viewer, &["view.collapse-all"]);
    assert_eq!(heights(&viewer), [56.0, 56.0]);
    zoom(
        &mut viewer,
        &["view.expand-all", r#"track.collapse {"track": 1}"#],
    );
    assert_eq!(heights(&viewer), [150.0, 56.0]);
    zoom(
        &mut viewer,
        &[r#"track.collapse {"track": 1, "on": false}"#],
    );
    assert_eq!(heights(&viewer), [150.0, 150.0]);
    zoom(&mut viewer, &["view.fit-height"]);
    assert_eq!(heights(&viewer), [200.0, 200.0]);
}
