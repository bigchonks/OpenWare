use super::COMMANDS;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// A session of one mono track named tone at 10 Hz, one second long, with `start` to `end` s
/// selected on it.
fn editor(start: f64, end: f64) -> Session {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let track = Track::new("tone", 10, vec![vec![0.5; 10]]);
    session.project.add_track(track);
    session.project.tracks[0].selected = true;
    (
        session.project.selection.start,
        session.project.selection.end,
    ) = (start, end);
    session
}

/// Sets Preferences' checkbox `key` to `on`.
fn check(session: &mut Session, key: &str, on: bool) {
    let changes = Json::object([(key, Json::Bool(on))]);
    session.project.preferences.change(&changes).unwrap();
}

/// The labels of the track at `index`, each as its text, start and end.
fn labels(session: &Session, index: usize) -> Vec<(String, f64, f64)> {
    let labels = session.project.tracks[index].labels.iter().flatten();
    let label = |label: &crate::model::label::Label| (label.text.clone(), label.start, label.end);
    labels.map(label).collect()
}

#[test]
fn typing_adds_a_label_at_the_selection_only_while_type_to_create_a_label_is_checked() {
    let mut session = editor(0.2, 0.4);
    let typed = Json::parse(r#"{"text": "Go"}"#).unwrap();
    session.run("label.type", &typed).unwrap();
    assert_eq!(
        session.project.tracks.len(),
        1,
        "unchecked, nothing changes"
    );
    check(&mut session, "typeToCreateALabel", true);
    session.run("label.type", &typed).unwrap();
    assert_eq!(session.project.tracks[1].name, "Labels 1");
    assert_eq!(labels(&session, 1), [("Go".to_string(), 0.2, 0.4)]);
    session.project.tracks[0].selected = false;
    session.run("label.type", &typed).unwrap();
    assert_eq!(labels(&session, 1).len(), 1, "no audio track is selected");
}

#[test]
fn an_action_that_needs_audio_selects_all_of_it_while_the_preference_asks() {
    let mut session = editor(0.5, 0.5);
    session.project.select_all_if_required();
    assert!(
        !session.project.audio_selected(),
        "unchecked, nothing changes"
    );
    check(&mut session, "selectAllAudioIfSelectionRequired", true);
    session.project.select_all_if_required();
    assert!(session.project.audio_selected());
    let selection = &session.project.selection;
    assert_eq!((selection.start, selection.end), (0.0, 1.0));
}
