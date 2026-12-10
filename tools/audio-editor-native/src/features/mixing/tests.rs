use super::COMMANDS;
use crate::model::mixing::{Mix, audible};
use crate::model::project::{Project, Track};
use crate::model::session::Session;
use crate::shared::json::Json;

/// A session of the mono tracks `names`, the ones `selected` marks selected.
fn mixer(names: &[&str], selected: &[bool]) -> Session {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    for (name, on) in names.iter().zip(selected) {
        let mut track = Track::new(name, 8, vec![vec![0.25; 8]]);
        track.selected = *on;
        session.project.tracks.push(track);
    }
    session
}

/// Runs each `command {args}` line, failing the test at the first that rejects.
fn steps(session: &mut Session, lines: &[&str]) {
    for line in lines {
        let (command, args) = line.split_once(' ').unwrap_or((line, "null"));
        let args = Json::parse(args).unwrap_or(Json::Null);
        assert_eq!(session.run(command, &args), Ok(Json::Null), "{line}");
    }
}

fn mixes(session: &Session) -> Vec<Mix> {
    session
        .project
        .tracks
        .iter()
        .map(|track| track.mix)
        .collect()
}

fn step_names(project: &Project) -> Vec<&str> {
    let steps = project.history.steps.iter().skip(1);
    steps.map(|step| step.name.as_str()).collect()
}

#[test]
fn mute_and_solo_flip_or_follow_on() {
    let mut session = mixer(&["tone", "gap"], &[false, false]);
    steps(
        &mut session,
        &[
            r#"track.mute {"track": 1}"#,
            r#"track.solo {"track": 0, "on": true}"#,
            r#"track.solo {"track": 0, "on": true}"#,
        ],
    );
    let [tone, gap] = [0, 1].map(|at| mixes(&session)[at]);
    assert!(gap.mute && !gap.solo && tone.solo && !tone.mute);
    steps(&mut session, &[r#"track.mute {"track": 1}"#]);
    assert!(!mixes(&session)[1].mute);
    let names = step_names(&session.project);
    assert_eq!(names, ["Mute", "Solo", "Solo", "Mute"]);
}

#[test]
fn without_a_track_the_first_selected_one_is_changed() {
    let mut session = mixer(&["tone", "gap"], &[false, true]);
    steps(&mut session, &["track.mute", r#"track.gain {"gain": -6}"#]);
    assert_eq!(mixes(&session)[1].gain, -6.0);
    assert!(mixes(&session)[1].mute && !mixes(&session)[0].mute);
    let missing = Json::parse(r#"{"track": 2, "gain": 1}"#).unwrap();
    assert!(session.run("track.gain", &missing).is_err());
}

#[test]
fn without_a_track_the_focused_one_comes_before_the_selected_one() {
    let mut session = mixer(&["tone", "gap"], &[true, false]);
    session.project.focus = Some(1);
    steps(&mut session, &["track.mute", "track.solo"]);
    assert!(mixes(&session)[1].mute && mixes(&session)[1].solo);
    assert!(!mixes(&session)[0].mute);
}

#[test]
fn gain_and_pan_are_kept_in_range_and_moving_on_joins_the_step() {
    let mut session = mixer(&["tone"], &[false]);
    steps(
        &mut session,
        &[
            r#"track.gain {"track": 0, "gain": -3}"#,
            r#"track.gain {"track": 0, "gain": -50}"#,
            r#"track.pan {"track": 0, "pan": 150}"#,
        ],
    );
    let mix = mixes(&session)[0];
    assert_eq!((mix.gain, mix.pan), (-36.0, 100.0));
    assert_eq!(step_names(&session.project), ["Gain", "Pan"]);
    session.project.go_to_step(1);
    assert_eq!(mixes(&session)[0].gain, -36.0);
}

#[test]
fn the_tracks_commands_act_on_every_or_the_selected_track() {
    let mut session = mixer(&["a", "b", "c"], &[true, false, true]);
    steps(&mut session, &["tracks.mute-all", "tracks.unmute"]);
    let muted = |session: &Session| {
        mixes(session)
            .iter()
            .map(|mix| mix.mute)
            .collect::<Vec<_>>()
    };
    assert_eq!(muted(&session), [false, true, false]);
    steps(&mut session, &["tracks.mute", "tracks.unmute-all"]);
    assert_eq!(muted(&session), [false; 3]);
    steps(&mut session, &["tracks.pan-left"]);
    let pans = |session: &Session| mixes(session).iter().map(|mix| mix.pan).collect::<Vec<_>>();
    assert_eq!(pans(&session), [-100.0, 0.0, -100.0]);
    steps(&mut session, &["tracks.pan-right"]);
    assert_eq!(pans(&session), [100.0, 0.0, 100.0]);
    steps(&mut session, &["tracks.pan-center"]);
    assert_eq!(pans(&session), [0.0; 3]);
}

#[test]
fn nothing_selected_changes_nothing_and_makes_no_step() {
    let mut session = mixer(&["a"], &[false]);
    steps(&mut session, &["tracks.mute", "tracks.pan-left"]);
    assert_eq!(mixes(&session), [Mix::default()]);
    assert!(step_names(&session.project).is_empty());
}

#[test]
fn pan_lowers_the_near_side_in_stereo_only_and_gain_scales_both() {
    let left = Mix {
        pan: -100.0,
        ..Mix::default()
    };
    assert_eq!([0, 1].map(|channel| left.factor(channel, 2)), [1.0, 0.0]);
    assert_eq!(left.factor(0, 1), 1.0);
    let half_right = Mix {
        gain: -6.0,
        pan: 50.0,
        ..Mix::default()
    };
    let [near, far] = [0, 1].map(|channel| half_right.factor(channel, 2));
    assert!((far - 0.501).abs() < 0.001 && (near - far / 2.0).abs() < 1e-6);
    assert!(half_right.panned() && !Mix::default().panned());
}

#[test]
fn soloed_tracks_are_heard_even_when_muted_and_otherwise_unmuted_ones() {
    let mut session = mixer(&["a", "b", "c"], &[false; 3]);
    steps(&mut session, &[r#"track.mute {"track": 1}"#]);
    let heard = |project: &Project| {
        let hears = audible(&project.tracks);
        let tracks = project.tracks.iter().filter(|track| hears(track));
        tracks.map(|track| track.name.clone()).collect::<Vec<_>>()
    };
    assert_eq!(heard(&session.project), ["a", "c"]);
    steps(&mut session, &[r#"track.solo {"track": 1}"#]);
    assert_eq!(heard(&session.project), ["b"]);
}

#[test]
fn the_state_and_the_project_file_keep_the_mix() {
    let mut session = mixer(&["a"], &[false]);
    let lines = [r#"track.gain {"track": 0, "gain": 2.5}"#, "track.solo"];
    steps(&mut session, &lines);
    let state = session.state();
    let track = &state.get("tracks").unwrap().as_array()[0];
    assert_eq!(track.get("gain"), Some(&Json::Number(2.5)));
    assert_eq!(track.get("solo"), Some(&Json::Bool(true)));
    assert_eq!(track.get("mute"), Some(&Json::Bool(false)));
    let reopened = Project::from_file(&session.project.to_file()).unwrap();
    assert_eq!(reopened.tracks[0].mix, mixes(&session)[0]);
}

#[test]
fn the_simple_solo_button_unsolos_the_other_tracks() {
    let mut session = mixer(&["tone", "gap"], &[false, false]);
    let simple = Json::parse(r#"{"soloButton": "simple"}"#).unwrap();
    session.project.preferences.change(&simple).unwrap();
    steps(
        &mut session,
        &[r#"track.solo {"track": 0}"#, r#"track.solo {"track": 1}"#],
    );
    let solos: Vec<bool> = mixes(&session).iter().map(|mix| mix.solo).collect();
    assert_eq!(solos, [false, true]);
    assert_eq!(step_names(&session.project), ["Solo", "Solo"]);
}
