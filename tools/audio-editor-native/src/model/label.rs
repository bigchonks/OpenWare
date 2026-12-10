//! Labels, which mark a point or a stretch of time with text on a label track, and how editing a
//! stretch of time on a label track moves them, as editing it on an audio track moves the audio.

use crate::model::project::{Project, Track};
use crate::shared::json::Json::{self, Number};

/// The name a new label track takes before its number.
pub const LABEL_TRACK_NAME: &str = "Labels";

/// A label: its text and the time it marks, a point while its start and end are equal.
#[derive(Clone, Debug, PartialEq)]
pub struct Label {
    pub text: String,
    pub start: f64,
    pub end: f64,
}

/// How a label lies against a stretch of time, edges included as Audacity includes them: a point
/// label on an edge of the stretch lies inside it.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Relation {
    /// The stretch covers all of the label.
    Covered,
    /// The label lies after the stretch.
    After,
    /// The label lies before the stretch.
    Before,
    /// The label holds all of the stretch, past both of its ends.
    Holds,
    /// The stretch starts inside the label and ends after it.
    Tail,
    /// The stretch starts before the label and ends inside it.
    Head,
}

impl Label {
    /// A label reading `text` from `start` to `end`.
    pub fn new(text: &str, (start, end): (f64, f64)) -> Label {
        let text = text.to_string();
        Label { text, start, end }
    }

    /// How the interface names it: its text and span, such as Verse, 0.500 to 0.800 s, or Intro,
    /// 0.200 s for a point label.
    pub fn name(&self) -> String {
        match self.end > self.start {
            true => format!("{}, {:.3} to {:.3} s", self.text, self.start, self.end),
            false => format!("{}, {:.3} s", self.text, self.start),
        }
    }

    /// The label as plain data: its text, start and end.
    pub fn to_json(&self) -> Json {
        let text = ("text", self.text.as_str().into());
        Json::object([
            text,
            ("start", Number(self.start)),
            ("end", Number(self.end)),
        ])
    }

    /// The label plain data describes, as `to_json` gives it.
    pub fn read(json: &Json) -> Option<Label> {
        let time = |key: &str| json.get(key).and_then(Json::as_f64);
        let text = json.get("text")?.as_str()?;
        Some(Label::new(text, (time("start")?, time("end")?)))
    }

    fn relation(&self, (start, end): (f64, f64)) -> Relation {
        if start <= self.start && self.end <= end {
            Relation::Covered
        } else if end <= self.start {
            Relation::After
        } else if self.end <= start {
            Relation::Before
        } else if self.start < start && end < self.end {
            Relation::Holds
        } else if self.start < start {
            Relation::Tail
        } else {
            Relation::Head
        }
    }
}

impl Track {
    /// An empty label track named `name`, at the project rate `rate`.
    pub fn label_track(name: &str, rate: u32) -> Track {
        let mut track = Track::empty(name, rate, 1);
        (track.labels, track.height) = (Some(Vec::new()), 80.0);
        track
    }

    /// True for a selected audio track, which effects, generators and recording act on.
    pub fn audio_selected(&self) -> bool {
        self.selected && self.holds_audio()
    }
}

impl Project {
    /// The labels of the selected label tracks whose edges the time from `start` to `end` snaps
    /// to, each with the index of its track, while Retain labels if selection snaps to a label is
    /// on in Preferences; none while it is off.
    pub fn snapped_labels(&self, (start, end): (f64, f64)) -> Vec<(usize, Label)> {
        if !self
            .preferences
            .checked("retainLabelsIfSelectionSnapsToALabel")
        {
            return Vec::new();
        }
        let snapped = |label: &&Label| label.start == start && label.end == end;
        let tracks = self
            .tracks
            .iter()
            .enumerate()
            .filter(|(_, track)| track.selected);
        let labels = tracks.flat_map(|(index, track)| {
            let labels = track.labels.iter().flatten().filter(snapped);
            labels.map(move |label| (index, label.clone()))
        });
        labels.collect()
    }

    /// Puts back each of `labels` an edit removed onto its track, as a point at `at` when it is
    /// given; one the track still holds stays as it is.
    pub fn retain_labels(&mut self, labels: Vec<(usize, Label)>, at: Option<f64>) {
        for (index, label) in labels {
            let (start, end) = at.map_or((label.start, label.end), |at| (at, at));
            let label = Label::new(&label.text, (start, end));
            let track = self
                .tracks
                .get_mut(index)
                .and_then(|track| track.labels.as_mut());
            if let Some(kept) = track.filter(|kept| !kept.contains(&label)) {
                place(kept, label);
            }
        }
    }

    /// Adds label track `name` of the `labels` `analyzer` found, as a step named after it.
    pub fn add_found(&mut self, analyzer: &str, name: &str, labels: Vec<Label>) {
        let mut track = Track::label_track(name, self.rate);
        track.labels = Some(labels);
        self.add_track(track);
        self.push_step(analyzer, format!("Applied analyzer: {analyzer}"));
    }
}

/// Puts `label` among `labels`, which are in time order, after those starting no later; its index.
pub fn place(labels: &mut Vec<Label>, label: Label) -> usize {
    let at = labels.partition_point(|other| other.start <= label.start);
    labels.insert(at, label);
    at
}

/// The labels and parts of labels that lie from `start` to `end`, still at that time, as a copy
/// of that time keeps them.
pub fn copied(labels: &[Label], (start, end): (f64, f64)) -> Vec<Label> {
    let part = |label: &Label| match label.relation((start, end)) {
        Relation::Covered => Some(label.clone()),
        Relation::Holds => Some(Label::new(&label.text, (start, end))),
        Relation::Tail => Some(Label::new(&label.text, (start, label.end))),
        Relation::Head => Some(Label::new(&label.text, (label.start, end))),
        Relation::After | Relation::Before => None,
    };
    labels.iter().filter_map(part).collect()
}

/// Removes the time from `start` to `end`, leaving it empty, as Delete and leave gap does: the
/// labels inside it go, and those partly inside it lose that part.
pub fn lifted(labels: &mut Vec<Label>, (start, end): (f64, f64)) {
    labels.retain(|label| label.relation((start, end)) != Relation::Covered);
    for label in labels.iter_mut() {
        match label.relation((start, end)) {
            Relation::Tail => label.end = start,
            Relation::Head => label.start = end,
            _ => {}
        }
    }
}

/// Removes the time from `start` to `end`, closing up behind it, as Delete does: the labels inside
/// it go, those partly inside it lose that part, and those after it move left by its length.
pub fn removed(labels: &mut Vec<Label>, (start, end): (f64, f64)) {
    let length = end - start;
    labels.retain(|label| label.relation((start, end)) != Relation::Covered);
    for label in labels.iter_mut() {
        match label.relation((start, end)) {
            Relation::After => {
                (label.start, label.end) = (label.start - length, label.end - length)
            }
            Relation::Holds => label.end -= length,
            Relation::Tail => label.end = start,
            Relation::Head => (label.start, label.end) = (start, label.end - length),
            Relation::Covered | Relation::Before => {}
        }
    }
}

/// Inserts at `at` the time from `from` to `to` holding the labels of `piece`, if it has any, as
/// Paste does: the labels after `at` move right by its length, and one holding `at` grows by it.
pub fn inserted(labels: &mut Vec<Label>, at: f64, piece: Option<&[Label]>, (from, to): (f64, f64)) {
    let length = to - from;
    for label in labels.iter_mut() {
        match label.relation((at, at)) {
            Relation::After => {
                (label.start, label.end) = (label.start + length, label.end + length)
            }
            Relation::Holds => label.end += length,
            _ => {}
        }
    }
    for label in piece.unwrap_or_default() {
        let moved = (label.start - from + at, label.end - from + at);
        place(labels, Label::new(&label.text, moved));
    }
}
