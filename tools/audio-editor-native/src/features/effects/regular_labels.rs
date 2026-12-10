//! Regular Interval Labels (audio.regular-labels).

use crate::model::effect::{Effect, Field, Process, checked, number};
use crate::model::{label::Label, project::Project};
use crate::shared::json::Json;

const NAME: &str = "Regular Interval Labels";

const BASES: [(&str, &str); 3] = [
    ("Number and Interval", "number-and-interval"),
    ("Number of Labels", "number-of-labels"),
    ("Label Interval", "label-interval"),
];

const DIGITS: [(&str, &str); 7] = [
    ("None - Text Only", "none"),
    ("1 Before Label", "1-before"),
    ("2 Before Label", "2-before"),
    ("3 Before Label", "3-before"),
    ("1 After Label", "1-after"),
    ("2 After Label", "2-after"),
    ("3 After Label", "3-after"),
];

const NO_YES: [(&str, &str); 2] = [("No", "false"), ("Yes", "true")];

const MESSAGES: [(&str, &str); 3] = [
    ("Details", "details"),
    ("Warnings only", "warnings"),
    ("None", "none"),
];

const BASED_ON: &str = "createLabelsBasedOn";
const REGION: &str = "lengthOfLabelRegion";
const ADJUST: &str = "adjustLabelIntervalToFitLength";
const NUMBERING: &str = "minimumNumberOfDigitsInLabel";

/// The most labels one run adds, which Number of labels and a short interval are checked against.
const MOST_LABELS: f64 = 100_000.0;

pub const REGULAR_INTERVAL_LABELS: Effect = Effect {
    fields: &[
        Field::choice(BASED_ON, "Create labels based on", &BASES),
        Field::number("numberOfLabels", "Number of labels", (1.0, MOST_LABELS))
            .at(10.0)
            .whole()
            .plain(),
        Field::number("labelInterval", "Label interval (seconds)", (0.001, 3600.0))
            .at(10.0)
            .plain(),
        Field::number(REGION, "Length of label region (seconds)", (0.0, 3600.0)).plain(),
        Field::choice(ADJUST, "Adjust label interval to fit length", &NO_YES),
        Field::text("labelText", "Label text", "Label"),
        Field::choice(NUMBERING, "Minimum number of digits in label", &DIGITS).at(2.0),
        Field::number(
            "beginNumberingFrom",
            "Begin numbering from",
            (0.0, i32::MAX as f64),
        )
        .at(1.0)
        .whole()
        .plain(),
        Field::choice("messageOnCompletion", "Message on completion", &MESSAGES),
    ],
    ..Effect::immediate(
        NAME,
        "tools.regular-interval-labels",
        "Tools",
        Process::Project(add_labels),
    )
};

fn add_labels(project: &mut Project, settings: &Json) -> Result<Json, String> {
    let start = project.selection.start;
    let (count, interval) = spacing(settings, project.selection.end - start);
    if count as f64 > MOST_LABELS {
        let most = MOST_LABELS;
        return Err(format!(
            "Choose an interval that gives at most {most} labels."
        ));
    }
    let region = number(settings, REGION);
    let label = |index: usize| {
        let at = start + index as f64 * interval;
        Label::new(&label_text(settings, index), (at, at + region))
    };
    project.add_found(NAME, "Labels", (0..count).map(label).collect());
    Ok(Json::object(Vec::new()))
}

/// Count and interval; Adjust ends the last region at `duration`.
pub(super) fn spacing(settings: &Json, duration: f64) -> (usize, f64) {
    let typed = number(settings, "numberOfLabels");
    let interval = number(settings, "labelInterval");
    let room = (duration - number(settings, REGION)).max(0.0);
    let adjust = checked(settings, ADJUST);
    let fitting = room / interval + 1.0;
    let (count, interval) = match settings.get(BASED_ON).and_then(Json::as_str) {
        Some("number-of-labels") => (typed, duration / typed),
        Some("label-interval") if adjust => (fitting.round(), interval),
        Some("label-interval") => ((fitting + 1e-9).floor(), interval),
        _ => (typed, interval),
    };
    match adjust && count > 1.0 {
        true => (count as usize, room / (count - 1.0)),
        false => (count as usize, interval),
    }
}

/// Label text and zero-padded number (start + `index`), either order.
pub(super) fn label_text(settings: &Json, index: usize) -> String {
    let text = settings.get("labelText").and_then(Json::as_str);
    let text = text.unwrap_or_default();
    let numbering = settings.get(NUMBERING).and_then(Json::as_str);
    let Some((digits, place)) = numbering.and_then(|x| x.split_once('-')) else {
        return text.into();
    };
    let width = digits.parse().unwrap_or(1);
    let number = number(settings, "beginNumberingFrom") as usize + index;
    match place {
        "before" => format!("{number:0width$}{text}"),
        _ => format!("{text}{number:0width$}"),
    }
}
