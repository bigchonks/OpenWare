use super::{COMMANDS, dialog::status};
use crate::model::session::Session;
use crate::model::settings;
use crate::model::updates::{Status, Updates};
use crate::shared::json::Json;
use openware_native::store::Store;
use std::{env, fs, process};

fn session() -> Session {
    Session::new(COMMANDS.to_vec(), None)
}

/// The field `name` of the state's updates, as text.
fn updates(session: &Session, name: &str) -> Option<String> {
    let state = session.state();
    let field = state.get("updates")?.get(name)?;
    field.as_str().map(str::to_string)
}

fn disabled(session: &Session) -> Vec<String> {
    let state = session.state();
    let disabled = state.get("disabled").map_or(&[][..], Json::as_array);
    disabled
        .iter()
        .filter_map(Json::as_str)
        .map(str::to_string)
        .collect()
}

fn channel(name: &str) -> Json {
    Json::object([("channel", name.into())])
}

#[test]
fn before_a_check_software_update_names_this_build_on_stable() {
    let session = session();
    let installed = updates(&session, "installed");
    assert_eq!(installed.as_deref(), Some(openware_native::version()));
    assert_eq!(updates(&session, "status").as_deref(), Some("unchecked"));
    assert_eq!(updates(&session, "channel").as_deref(), Some("stable"));
    assert!(disabled(&session).contains(&"updates.install".to_string()));
}

#[test]
fn the_channel_is_stable_or_preview() {
    let mut session = session();
    let chosen = session.run("updates.channel", &channel("preview"));
    assert_eq!(chosen, Ok(Json::Null));
    assert!(session.run("updates.channel", &channel("nightly")).is_err());
    assert_eq!(updates(&session, "channel").as_deref(), Some("preview"));
    assert!(session.project.problem.is_some());
}

#[test]
fn nothing_installs_until_a_version_is_offered() {
    let mut session = session();
    assert!(session.run("updates.install", &Json::Null).is_err());
    assert_eq!(session.updates.status, Status::Unchecked);
}

#[test]
fn a_build_without_an_update_site_cannot_check() {
    let mut session = session();
    let checked = session.run("help.check-for-updates", &Json::Null);
    let problem = checked.err().unwrap_or_default();
    assert!(
        problem.starts_with("Updates could not be checked."),
        "{problem}"
    );
    assert_eq!(updates(&session, "status").as_deref(), Some("unchecked"));
}

#[test]
fn the_interface_runs_a_command_of_software_update_as_a_task() {
    let mut session = session();
    session.start("updates.channel", &channel("preview"));
    assert_eq!(session.busy(), Some("updates.channel"));
    assert!(disabled(&session).contains(&"help.check-for-updates".to_string()));
    let finished = loop {
        if let Some(finished) = session.finish() {
            break finished;
        }
    };
    assert_eq!(finished, ("updates.channel", Ok(Json::Null)));
    assert_eq!(session.busy(), None);
    assert_eq!(updates(&session, "channel").as_deref(), Some("preview"));
}

#[test]
fn update_status_reads_what_the_last_check_found() {
    let mut updates = Updates::default();
    let unchecked = status(&updates, None);
    assert_eq!(unchecked, "Updates have not been checked yet.");
    let checking = status(&updates, Some("help.check-for-updates"));
    assert_eq!(checking, "Checking for updates.");
    updates.status = Status::Current;
    let current = format!("Audio editor {} is up to date.", openware_native::version());
    assert_eq!(status(&updates, None), current);
}

#[test]
fn a_kept_setting_survives_other_settings() {
    let folder = env::temp_dir().join(format!("audio-editor-settings-{}", process::id()));
    let store = Store::in_folder(&folder);
    settings::write(&store, "updateChannel", "stable");
    settings::write(&store, "other", "kept");
    settings::write(&store, "updateChannel", "preview");
    let kept = settings::read(&store);
    let _ = fs::remove_dir_all(&folder);
    assert_eq!(
        kept.get("updateChannel").and_then(Json::as_str),
        Some("preview")
    );
    assert_eq!(kept.get("other").and_then(Json::as_str), Some("kept"));
}
