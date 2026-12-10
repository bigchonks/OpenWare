use super::{CHANNEL_COMMANDS, COMMANDS, FOCUS_COMMANDS, FORMAT_COMMANDS, LABEL_COMMANDS};
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// A session at 10 Hz whose tracks are named `names`, each one second of mono audio.
pub(super) fn tracks(names: &[&str]) -> Session {
    let commands = [
        &COMMANDS[..],
        &FOCUS_COMMANDS,
        &CHANNEL_COMMANDS,
        &FORMAT_COMMANDS,
        &LABEL_COMMANDS,
    ];
    let mut session = Session::new(commands.concat(), None);
    let track = |name: &&str| Track::new(name, 10, vec![vec![0.5; 10]]);
    session.project.tracks = names.iter().map(track).collect();
    session.project.rate = 10;
    session
}

/// Runs `command` with the arguments `args` gives as JSON.
pub(super) fn run(session: &mut Session, command: &str, args: &str) -> Result<Json, String> {
    let args = Json::parse(args).unwrap_or(Json::Null);
    session.run(command, &args)
}

pub(super) fn names(session: &Session) -> Vec<&str> {
    let tracks = session.project.tracks.iter();
    tracks.map(|track| track.name.as_str()).collect()
}

pub(super) fn selected(session: &Session) -> Vec<bool> {
    let tracks = session.project.tracks.iter();
    tracks.map(|track| track.selected).collect()
}

#[test]
fn new_tracks_take_the_first_free_number_and_are_selected_alone() {
    let mut session = tracks(&["tone"]);
    session.project.tracks[0].selected = true;
    assert_eq!(run(&mut session, "tracks.add-mono", "null"), Ok(Json::Null));
    assert_eq!(
        run(&mut session, "tracks.add-stereo", "null"),
        Ok(Json::Null)
    );
    assert_eq!(names(&session), ["tone", "Audio 1", "Audio 2"]);
    assert_eq!(selected(&session), [false, false, true]);
    let [mono, stereo] = [1, 2].map(|at| &session.project.tracks[at]);
    assert_eq!((mono.channels, stereo.channels), (1, 2));
    assert!(mono.clips.is_empty() && stereo.rate == 10);
    let history = &session.project.history;
    assert_eq!(
        history.undoes().map(|step| step.name.as_str()),
        Some("New Track")
    );
}

#[test]
fn removing_takes_the_selected_tracks_and_deleting_the_one_named() {
    let mut session = tracks(&["tone", "stereo", "gap"]);
    session.project.tracks[0].selected = true;
    session.project.tracks[2].selected = true;
    assert_eq!(run(&mut session, "tracks.remove", "null"), Ok(Json::Null));
    assert_eq!(names(&session), ["stereo"]);
    let missing = run(&mut session, "track.delete", r#"{"track": 1}"#);
    assert_eq!(missing, Err("There is no such track.".to_string()));
    assert_eq!(
        run(&mut session, "track.delete", r#"{"track": 0}"#),
        Ok(Json::Null)
    );
    assert!(names(&session).is_empty());
}

#[test]
fn renaming_gives_the_track_its_new_name_as_a_step() {
    let mut session = tracks(&["tone"]);
    let args = r#"{"track": 0, "name": "Lead"}"#;
    assert_eq!(run(&mut session, "track.rename", args), Ok(Json::Null));
    assert_eq!(names(&session), ["Lead"]);
    let step = session.project.history.undoes();
    let described = step.map(|step| step.description.as_str());
    assert_eq!(described, Some("Renamed 'tone' to 'Lead'"));
    assert!(run(&mut session, "track.rename", r#"{"track": 0}"#).is_err());
}

#[test]
fn tracks_move_up_down_to_the_ends_and_to_a_place() {
    let mut session = tracks(&["tone", "stereo", "gap"]);
    let steps = [
        (
            "track.move-top",
            r#"{"track": 2}"#,
            ["gap", "tone", "stereo"],
        ),
        (
            "track.move-down",
            r#"{"track": 0}"#,
            ["tone", "gap", "stereo"],
        ),
        (
            "track.move-bottom",
            r#"{"track": 0}"#,
            ["gap", "stereo", "tone"],
        ),
        (
            "track.move-up",
            r#"{"track": 2}"#,
            ["gap", "tone", "stereo"],
        ),
        (
            "track.move",
            r#"{"track": 0, "to": 9}"#,
            ["tone", "stereo", "gap"],
        ),
    ];
    for (command, args, order) in steps {
        assert_eq!(run(&mut session, command, args), Ok(Json::Null));
        assert_eq!(names(&session), order, "after {command}");
    }
}

#[test]
fn a_move_that_changes_nothing_adds_no_step() {
    let mut session = tracks(&["tone", "gap"]);
    let before = session.project.history.steps.len();
    assert_eq!(
        run(&mut session, "track.move-up", r#"{"track": 0}"#),
        Ok(Json::Null)
    );
    assert_eq!(session.project.history.steps.len(), before);
    assert!(run(&mut session, "track.move", r#"{"track": 0}"#).is_err());
}
