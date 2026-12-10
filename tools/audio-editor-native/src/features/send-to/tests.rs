use super::{Piece, What, file_name, nothing, pieces, track_named, track_piece};
use crate::app::new_session;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// A session with two tracks at 100 Hz: level, 1 s long, and long, 3 s long.
fn session() -> Session {
    let mut session = new_session(None);
    let level = Track::new("level", 100, vec![vec![0.5; 100]]);
    let long = Track::new("long", 100, vec![vec![0.25; 300]]);
    session.project.tracks.extend([level, long]);
    session
}

/// Selects `start` to `end` s on the tracks at `tracks`.
fn select(session: &mut Session, (start, end): (f64, f64), tracks: &[usize]) {
    (
        session.project.selection.start,
        session.project.selection.end,
    ) = (start, end);
    for (at, track) in session.project.tracks.iter_mut().enumerate() {
        track.selected = tracks.contains(&at);
    }
}

fn send_to(session: &mut Session, args: &str) -> Result<Json, String> {
    session.run("file.send-to", &Json::parse(args).unwrap())
}

fn mix(name: &str, selection: bool) -> Piece {
    Piece {
        name: name.to_string(),
        track: None,
        selection,
    }
}

#[test]
fn an_app_that_is_not_installed_is_a_problem_that_names_it() {
    let mut session = session();
    let problem = send_to(&mut session, r#"{"app": "no-such-openware-app"}"#).unwrap_err();
    assert!(problem.contains("no-such-openware-app"), "{problem}");
    assert!(problem.contains(".wav"), "{problem}");
    assert_eq!(session.project.problem, Some(problem));
}

#[test]
fn a_project_without_tracks_has_no_audio_to_send() {
    let mut session = new_session(None);
    for what in ["project", "selection", "tracks"] {
        let args = format!(r#"{{"app": "no-such-openware-app", "what": "{what}"}}"#);
        let problem = send_to(&mut session, &args);
        assert_eq!(problem, Err("There is no audio to send.".to_string()));
    }
}

#[test]
fn the_app_has_to_be_named_and_what_to_send_known() {
    let mut session = session();
    let problem = send_to(&mut session, "{}");
    assert_eq!(
        problem,
        Err("Name the app to send to with app.".to_string())
    );
    let problem = send_to(&mut session, r#"{"app": "wave-editor", "what": "labels"}"#);
    assert_eq!(problem, Err("labels is not something to send.".to_string()));
    assert_eq!(What::read(&Json::Null), Ok(What::Project));
}

#[test]
fn the_project_and_the_selection_are_one_file_under_the_default_name_of_an_export() {
    let mut session = session();
    let name = format!("{}.wav", session.project.title());
    assert_eq!(file_name(&session.project), name);
    assert_eq!(
        pieces(&session.project, What::Project),
        Ok(vec![mix(&name, false)])
    );
    select(&mut session, (0.25, 0.75), &[0]);
    assert_eq!(
        pieces(&session.project, What::Selection),
        Ok(vec![mix(&name, true)])
    );
}

#[test]
fn the_selection_needs_a_selected_time_on_a_selected_track() {
    let mut session = session();
    let needed = Some("Select the audio to send first.");
    select(&mut session, (0.5, 0.5), &[0]);
    assert_eq!(nothing(&session.project, What::Selection), needed);
    select(&mut session, (0.25, 0.75), &[]);
    assert_eq!(nothing(&session.project, What::Selection), needed);
    assert_eq!(nothing(&session.project, What::Project), None);
    select(&mut session, (0.25, 0.75), &[1]);
    assert_eq!(nothing(&session.project, What::Selection), None);
}

#[test]
fn each_selected_track_is_a_file_named_after_it_whether_it_is_heard_or_not() {
    let mut session = session();
    select(&mut session, (0.5, 0.5), &[]);
    let needed = "Select the tracks to send first.".to_string();
    assert_eq!(pieces(&session.project, What::Tracks), Err(needed));

    select(&mut session, (0.5, 0.5), &[0, 1]);
    let track = |name: &str, at: usize| Piece {
        name: name.to_string(),
        track: Some(at),
        selection: true,
    };
    let both = Ok(vec![track("level.wav", 0), track("long.wav", 1)]);
    assert_eq!(pieces(&session.project, What::Tracks), both);
    session.project.tracks[0].mix.mute = true;
    session.project.tracks[1].mix.mute = true;
    assert_eq!(pieces(&session.project, What::Tracks), both);
    select(&mut session, (0.5, 0.5), &[1]);
    session.project.tracks[0].mix.solo = true;
    assert_eq!(
        pieces(&session.project, What::Tracks),
        Ok(vec![track("long.wav", 1)])
    );
}

#[test]
fn a_track_is_written_alone_and_whole_also_when_muted_and_the_project_stays_as_it_was() {
    let mut session = session();
    select(&mut session, (0.25, 0.75), &[0, 1]);
    session.project.tracks[1].mix.mute = true;
    session.project.tracks[0].mix.solo = true;
    let folder = std::env::temp_dir().join(format!("send-to-{}", std::process::id()));
    std::fs::create_dir_all(&folder).unwrap();
    let file = folder.join("long.wav");
    let piece = Piece {
        name: "long.wav".to_string(),
        track: Some(1),
        selection: true,
    };
    super::write(&mut session, &piece, &file.to_string_lossy()).unwrap();
    let listed = super::listed(&file);
    assert_eq!(listed.get("name").and_then(Json::as_str), Some("long.wav"));
    assert_eq!(listed.get("seconds"), Some(&Json::Number(3.0)));
    let bytes = std::fs::read(&file).unwrap();
    let audio = crate::shared::decode::wav(&bytes).unwrap();
    let peak = audio.channels[0]
        .iter()
        .fold(0.0f32, |peak, s| peak.max(s.abs()));
    // The muted track at 0.25 alone, without the soloed one at 0.5; the rate change rings a little.
    assert!((0.2..0.35).contains(&peak), "the track's own audio, {peak}");
    let selection = &session.project.selection;
    assert_eq!((selection.start, selection.end), (0.25, 0.75));
    let tracks = &session.project.tracks;
    assert!(tracks.iter().all(|track| track.selected));
    let mix = |at: usize| (tracks[at].mix.mute, tracks[at].mix.solo);
    assert_eq!((mix(0), mix(1)), ((false, true), (true, false)));
    std::fs::remove_dir_all(&folder).unwrap();
}

#[test]
fn a_named_track_is_one_file_whether_it_is_selected_or_not() {
    let mut session = session();
    select(&mut session, (0.25, 0.75), &[0]);
    let named = |args: &str| track_named(&Json::parse(args).unwrap());
    assert_eq!(named(r#"{"track": 1}"#), Ok(Some(1)));
    assert_eq!(named(r#"{"track": 1, "what": "tracks"}"#), Ok(Some(1)));
    assert_eq!(named(r#"{"what": "tracks"}"#), Ok(None));
    assert!(named(r#"{"track": 1, "what": "selection"}"#).is_err());

    let long = Piece {
        name: "long.wav".to_string(),
        track: Some(1),
        selection: true,
    };
    assert_eq!(track_piece(&session.project, 1), Ok(long));
    let nothing = "There is no audio to send.".to_string();
    assert_eq!(track_piece(&session.project, 5), Err(nothing.clone()));
    session.project.tracks[1].clips.clear();
    assert_eq!(track_piece(&session.project, 1), Err(nothing.clone()));
    let problem = send_to(&mut session, r#"{"app": "wave-editor", "track": 1}"#);
    assert_eq!(problem, Err(nothing));
}
