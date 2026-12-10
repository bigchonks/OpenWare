use super::COMMANDS;
use crate::model::project::Track;
use crate::model::session::Session;
use crate::shared::json::Json;

/// Runs `command` on a selected mono track at 4 Hz holding the samples 1 to 8 in one clip, with
/// 0.5 to 1.5 s selected; then each clip as its start in frames and its samples.
fn after(command: &str) -> (Session, Vec<(f64, Vec<f32>)>) {
    let mut session = Session::new(COMMANDS.to_vec(), None);
    let samples = (1..=8).map(|sample| sample as f32).collect();
    session
        .project
        .add_track(Track::new("ramp", 4, vec![samples]));
    session.project.tracks[0].selected = true;
    let selection = &mut session.project.selection;
    (selection.start, selection.end) = (0.5, 1.5);
    assert_eq!(session.run(command, &Json::Null), Ok(Json::Null));
    let clips = session.project.tracks[0].clips.iter();
    let clips = clips.map(|clip| (clip.start * 4.0, clip.channels[0].clone()));
    let clips = clips.collect();
    (session, clips)
}

#[test]
fn delete_leave_gap_splits_the_clip_around_empty_time() {
    let (session, clips) = after("edit.delete-leave-gap");
    let expected = [(0.0, vec![1.0, 2.0]), (6.0, vec![7.0, 8.0])];
    assert_eq!(clips, expected);
    assert!(session.project.clipboard.is_none());
    assert_eq!(
        session
            .project
            .history
            .undoes()
            .map(|step| step.name.as_str()),
        Some("Delete and leave gap")
    );
}

#[test]
fn cut_leave_gap_keeps_the_audio_on_the_clipboard() {
    let (session, clips) = after("edit.cut-leave-gap");
    assert_eq!(clips.len(), 2);
    let clipboard = session
        .project
        .clipboard
        .as_ref()
        .map(|board| &board.tracks[0].clips[0]);
    assert_eq!(
        clipboard.map(|clip| clip.channels[0].clone()),
        Some(vec![3.0, 4.0, 5.0, 6.0])
    );
}

#[test]
fn silence_zeroes_the_selection_and_keeps_one_clip() {
    let (_, clips) = after("edit.silence");
    let expected = vec![1.0, 2.0, 0.0, 0.0, 0.0, 0.0, 7.0, 8.0];
    assert_eq!(clips, [(0.0, expected)]);
}

#[test]
fn trim_keeps_only_the_selection_at_its_time() {
    let (_, clips) = after("edit.trim");
    assert_eq!(clips, [(2.0, vec![3.0, 4.0, 5.0, 6.0])]);
}
