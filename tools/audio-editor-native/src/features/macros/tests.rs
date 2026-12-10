use crate::app::new_session;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// A session with one track of 2 s at 100 Hz, every sample 0.5, nothing selected.
fn session() -> Session {
    let mut session = new_session(None);
    let track = Track::new("level", 100, vec![vec![0.5; 200]]);
    session.project.tracks.push(track);
    session
}

fn run(session: &mut Session, id: &str, args: &str) -> Result<Json, String> {
    session.run(id, &Json::parse(args).unwrap())
}

fn samples(session: &Session) -> Vec<f32> {
    session.project.tracks[0].clips[0].channels[0].clone()
}

#[test]
fn fade_ends_fades_the_first_and_the_last_second_as_one_step() {
    let mut session = session();
    let steps = session.project.history.steps.len();
    assert_eq!(
        run(&mut session, "tools.apply-macro", r#"{"macro": 0}"#),
        Ok(Json::Null)
    );
    let faded = samples(&session);
    assert!(
        faded[0].abs() < 0.01 && faded[199].abs() < 0.01,
        "{faded:?}"
    );
    assert!((faded[99] - 0.5).abs() < 0.02 && (faded[100] - 0.5).abs() < 0.02);
    let history = &session.project.history;
    assert_eq!(history.steps.len(), steps + 1);
    assert_eq!(history.steps[steps].name, "Apply Macro");
}

#[test]
fn a_saved_macro_is_listed_and_applies_its_steps() {
    let mut session = session();
    let flip = r#"{"name": "Flip", "steps": [{"command": "effect.invert", "args": {}}]}"#;
    assert_eq!(run(&mut session, "macro.save", flip), Ok(Json::Null));
    let names = session.state().get("macros").cloned();
    let expected = ["Fade Ends", "MP3 Conversion", "Flip"]
        .into_iter()
        .collect();
    assert_eq!(names, Some(expected));
    assert_eq!(
        run(&mut session, "tools.apply-macro", r#"{"macro": 2}"#),
        Ok(Json::Null)
    );
    assert!(samples(&session).iter().all(|sample| *sample == -0.5));
}

#[test]
fn a_failing_step_leaves_the_project_as_it_was() {
    let mut session = session();
    let steps = r#"[{"command": "effect.invert", "args": {}}, {"command": "select.time", "args": {"start": "soon"}}]"#;
    let save = format!(r#"{{"name": "Broken", "steps": {steps}}}"#);
    assert_eq!(run(&mut session, "macro.save", &save), Ok(Json::Null));
    assert!(run(&mut session, "tools.apply-macro", r#"{"macro": 2}"#).is_err());
    assert!(samples(&session).iter().all(|sample| *sample == 0.5));
}

#[test]
fn bad_input_changes_nothing() {
    let mut session = session();
    let cases = [
        ("tools.apply-macro", r#"{"macro": 99}"#),
        ("tools.apply-macro", r#"{"macro": -1}"#),
        ("tools.apply-macro", "null"),
        ("macro.save", r#"{"name": "", "steps": []}"#),
        (
            "macro.save",
            r#"{"name": "Loop", "steps": [{"command": "tools.apply-macro", "args": {"macro": 2}}]}"#,
        ),
        (
            "macro.save",
            r#"{"name": "Odd", "steps": [{"command": "no.such"}]}"#,
        ),
        ("macro.save", r#"{"name": "Odd", "steps": "effect.invert"}"#),
        ("macro.files", r#"{"macro": 0, "files": []}"#),
        (
            "macro.files",
            r#"{"macro": 0, "files": [{"name": "x.wav", "path": "/no/such/x.wav"}]}"#,
        ),
    ];
    for (id, args) in cases {
        assert!(run(&mut session, id, args).is_err(), "{id} {args}");
    }
    assert_eq!(session.macros.list.len(), 2);
    assert_eq!(session.project.tracks.len(), 1);
}
