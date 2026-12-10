//! Label files: Audacity's tab-separated label text, SubRip and WebVTT, which File > Import >
//! Labels reads and Export Labels writes.

use crate::model::label::Label;
use crate::model::project::Project;

/// The labels a label file holds: its cues when it is a SubRip or WebVTT file, else a label per
/// line of start, end and text separated by tabs. Lines it cannot read, such as the frequency
/// lines of the extended style, are left out.
pub fn read(text: &str) -> Vec<Label> {
    let text = text.trim_start_matches('\u{feff}').replace("\r\n", "\n");
    match text.contains("-->") {
        true => text.split("\n\n").filter_map(cue).collect(),
        false => text.lines().filter_map(text_line).collect(),
    }
}

/// The label a line of label text gives: start, end and text, or start and text for a point.
fn text_line(line: &str) -> Option<Label> {
    let mut fields = line.splitn(3, '\t');
    let start: f64 = fields.next()?.trim().parse().ok()?;
    let second = fields.next().unwrap_or_default();
    let (end, text) = match second.trim().parse::<f64>() {
        Ok(end) => (end.max(start), fields.next().unwrap_or_default()),
        Err(_) => (start, second),
    };
    Some(Label::new(text, (start, end)))
}

/// The label a cue gives: the times on its line with -->, and the lines after it as its text.
fn cue(block: &str) -> Option<Label> {
    let mut lines = block.lines().skip_while(|line| !line.contains("-->"));
    let (start, end) = lines.next()?.split_once("-->")?;
    let (start, end) = (cue_time(start)?, cue_time(end)?);
    let text: Vec<&str> = lines.collect();
    Some(Label::new(&text.join("\n"), (start, end.max(start))))
}

/// The seconds a cue time gives, such as 00:01:02,500, or 01:02.500 without the hours.
fn cue_time(time: &str) -> Option<f64> {
    let time = time.split_whitespace().next()?.replace(',', ".");
    time.split(':').try_fold(0.0, |total, part| {
        Some(total * 60.0 + part.parse::<f64>().ok()?)
    })
}

/// A cue time as SubRip, with `mark` `,`, or WebVTT, with `.`, writes it: 00:01:02,500.
fn written_time(seconds: f64, mark: char) -> String {
    let milliseconds = (seconds.max(0.0) * 1000.0).round() as u64;
    let (hours, minutes) = (milliseconds / 3_600_000, milliseconds / 60_000 % 60);
    let (seconds, milliseconds) = (milliseconds / 1000 % 60, milliseconds % 1000);
    format!("{hours:02}:{minutes:02}:{seconds:02}{mark}{milliseconds:03}")
}

/// A label file of the kind `extension` names holding `labels`: srt for SubRip, vtt for WebVTT,
/// else label text, a line per label of start, end and text separated by tabs. The `extended`
/// style follows each with a line of the label's lowest and highest frequency, -1 for none.
pub fn write<'a>(
    labels: impl Iterator<Item = &'a Label>,
    extension: &str,
    extended: bool,
) -> String {
    let mark = if extension == "srt" { ',' } else { '.' };
    let cue = |label: &Label| {
        let (start, end) = (
            written_time(label.start, mark),
            written_time(label.end, mark),
        );
        format!("{start} --> {end}\n{}\n\n", label.text)
    };
    let frequencies = if extended { FREQUENCIES } else { "" };
    let line = |label: &Label| {
        let (start, end) = (label.start, label.end);
        format!("{start:.6}\t{end:.6}\t{}\n{frequencies}", label.text)
    };
    match extension {
        "srt" => labels
            .enumerate()
            .map(|(index, label)| format!("{}\n{}", index + 1, cue(label)))
            .collect(),
        "vtt" => labels.fold("WEBVTT\n\n".to_string(), |file, label| file + &cue(label)),
        _ => labels.map(line).collect(),
    }
}

/// The frequency line of the extended style for a label without frequencies.
const FREQUENCIES: &str = "\\\t-1.000000\t-1.000000\n";

/// Whether label text is exported in the extended style, as Exported label style in Preferences
/// chooses.
pub fn extended_labels(project: &Project) -> bool {
    project.preferences.text("exportedLabelStyle") == "extended"
}

impl Project {
    /// The labels of every label track, track by track, as a label file of the kind the extension
    /// of `name` gives, label text by default; with no labels it rejects.
    pub fn labels_file(&self, name: Option<&str>) -> Result<Vec<u8>, String> {
        let extension = name.and_then(|name| name.rsplit_once('.'));
        let extension = extension.map(|(_, extension)| extension.to_ascii_lowercase());
        let labels = self
            .tracks
            .iter()
            .filter_map(|track| track.labels.as_deref());
        let mut labels = labels.flatten().peekable();
        if labels.peek().is_none() {
            return Err("There are no labels to export.".to_string());
        }
        let extension = extension.as_deref().unwrap_or("txt");
        Ok(write(labels, extension, extended_labels(self)).into_bytes())
    }
}
