use super::tests::{names, tracks};
use crate::model::label::Label;
use crate::model::label_file::{read, write};
use crate::shared::chosen_files::files_argument;
use crate::shared::json::Json;
use std::path::PathBuf;

/// The label text of the labels.txt fixture: a point label and a region label.
const LABEL_TEXT: &str = "0.200000\t0.200000\tIntro\n0.500000\t0.800000\tVerse\n";

/// Intro at 0.2 s and Verse from 0.5 to 0.8 s, as labels.txt holds them.
fn intro_and_verse() -> Vec<Label> {
    vec![
        Label::new("Intro", (0.2, 0.2)),
        Label::new("Verse", (0.5, 0.8)),
    ]
}

/// A file named `name` in the temporary folder, holding `text`.
fn label_file(name: &str, text: &str) -> PathBuf {
    let folder = std::env::temp_dir().join(format!("label-files-{}", std::process::id()));
    std::fs::create_dir_all(&folder).unwrap();
    let path = folder.join(name);
    std::fs::write(&path, text).unwrap();
    path
}

#[test]
fn label_text_reads_points_regions_and_lines_without_an_end() {
    assert_eq!(read(LABEL_TEXT), intro_and_verse());
    let text = "1.5\tOutro\n\\\t100.0\t2000.0\nnot a label\n";
    assert_eq!(read(text), vec![Label::new("Outro", (1.5, 1.5))]);
}

#[test]
fn subrip_and_webvtt_cues_read_as_labels() {
    let subrip = "\u{feff}1\r\n00:00:00,200 --> 00:00:00,200\r\nIntro\r\n\r\n2\r\n00:00:00,500 --> 00:00:00,800\r\nVerse\r\n";
    assert_eq!(read(subrip), intro_and_verse());
    let webvtt =
        "WEBVTT\n\n00:00.200 --> 00:00.200\nIntro\n\n00:00.500 --> 00:00.800 align:start\nVerse\n";
    assert_eq!(read(webvtt), intro_and_verse());
}

#[test]
fn labels_write_as_text_subrip_and_webvtt() {
    let labels = intro_and_verse();
    assert_eq!(write(labels.iter(), "txt", false), LABEL_TEXT);
    let subrip = write(labels.iter(), "srt", false);
    assert!(subrip.starts_with("1\n00:00:00,200 --> 00:00:00,200\nIntro\n\n2\n"));
    assert!(subrip.contains("00:00:00,500 --> 00:00:00,800\nVerse"));
    let webvtt = write(labels.iter(), "vtt", false);
    assert!(webvtt.starts_with("WEBVTT\n\n00:00:00.200 --> 00:00:00.200\nIntro\n\n"));
    let late = [Label::new("Late", (3725.5, 3725.5))];
    assert!(write(late.iter(), "srt", false).contains("01:02:05,500"));
}

#[test]
fn importing_a_label_file_adds_a_label_track_named_after_it() {
    let mut session = tracks(&["tone"]);
    let path = label_file("labels.txt", LABEL_TEXT);
    let files = files_argument(&[path]);
    session.run("file.import-labels", &files).unwrap();
    assert_eq!(names(&session), ["tone", "labels"]);
    let labels = session.project.tracks[1].labels.clone();
    assert_eq!(labels, Some(intro_and_verse()));
    assert_eq!(session.project.history.undoes().unwrap().name, "Import");
}

#[test]
fn a_missing_label_file_is_a_problem_and_imports_nothing() {
    let mut session = tracks(&["tone"]);
    let mut files = files_argument(&[label_file("empty.srt", "")]);
    files = Json::parse(&files.to_string().replace("empty.srt\"}", "missing.srt\"}")).unwrap();
    assert!(session.run("file.import-labels", &files).is_err());
    assert_eq!(names(&session), ["tone"]);
}

#[test]
fn every_label_track_saves_its_labels_and_none_rejects() {
    let mut session = tracks(&["tone"]);
    assert!(session.project.labels_file(Some("labels.txt")).is_err());
    let files = files_argument(&[label_file("cues.srt", LABEL_TEXT)]);
    session.run("file.import-labels", &files).unwrap();
    let saved = session.project.labels_file(Some("Labels.SRT")).unwrap();
    assert!(
        String::from_utf8(saved)
            .unwrap()
            .starts_with("1\n00:00:00,200")
    );
    let saved = session.project.labels_file(None).unwrap();
    assert_eq!(String::from_utf8(saved).unwrap(), LABEL_TEXT);
}
