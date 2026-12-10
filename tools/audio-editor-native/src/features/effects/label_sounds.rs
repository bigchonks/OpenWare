//! Label Sounds (audio.label-sounds).

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::{field::Choices, label::Label, label::place};
use crate::model::{process::selected_audio, project::Project};
use crate::shared::{dynamics::gain, json::Json};

/// Seconds per sound/silence block.
const BLOCK: f64 = 0.01;
/// Max silence/interval/margin, s.
const LONGEST: f64 = 7200.0;

const MEASURES: Choices = &[
    ("Peak level", "peak-level"),
    ("Average level", "average-level"),
    ("RMS level", "rms-level"),
];

const LABEL_TYPES: Choices = &[
    ("Point before sound", "point-before-sound"),
    ("Point after sound", "point-after-sound"),
    ("Region around sounds", "region-around-sounds"),
    ("Region between sounds", "region-between-sounds"),
];

const fn seconds(arg: &'static str, label: &'static str) -> Field {
    Field::number(arg, label, (0.0, LONGEST)).plain()
}

pub const LABEL_SOUNDS: Effect = Effect {
    fields: &[
        Field::number("thresholdLevel", "Threshold level (dB)", (-100.0, 0.0)).at(-30.0),
        Field::choice("thresholdMeasurement", "Threshold measurement", MEASURES),
        seconds(
            "minimumSilenceDuration",
            "Minimum silence duration (seconds)",
        )
        .at(1.0),
        seconds("minimumLabelInterval", "Minimum label interval (seconds)").at(1.0),
        Field::choice("labelType", "Label type", LABEL_TYPES).at(2.0),
        seconds("maximumLeadingSilence", "Maximum leading silence (seconds)"),
        seconds(
            "maximumTrailingSilence",
            "Maximum trailing silence (seconds)",
        ),
        Field::text("labelText", "Label text", "Sound ##1"),
    ],
    ..Effect::immediate(
        "Label Sounds",
        "analyze.label-sounds",
        "Analyze",
        Process::Project(label_sounds),
    )
};

fn chosen<'a>(settings: &'a Json, arg: &str) -> &'a str {
    settings.get(arg).and_then(Json::as_str).unwrap_or_default()
}

fn label_sounds(project: &mut Project, settings: &Json) -> Result<Json, String> {
    let span = (project.selection.start, project.selection.end);
    let mut labels = Vec::new();
    for track in project.tracks.iter().filter(|track| track.audio_selected()) {
        let found = sounds(&selected_audio(track, span), track.rate(), settings);
        let found = found.iter().map(|(from, to)| (span.0 + from, span.0 + to));
        for span in spaced(found.collect(), settings, span) {
            place(&mut labels, Label::new("", span));
        }
    }
    let text = chosen(settings, "labelText");
    for (index, label) in labels.iter_mut().enumerate() {
        label.text = numbered(text, index);
    }
    project.add_found("Label Sounds", "Label Sounds", labels);
    Ok(Json::object(Vec::new()))
}

/// Sound spans (s), joined across short silences.
fn sounds(audio: &[Vec<f32>], rate: f64, settings: &Json) -> Vec<(f64, f64)> {
    let threshold = gain(number(settings, "thresholdLevel"));
    let block = (BLOCK * rate).round().max(1.0) as usize;
    let frames = audio.first().map_or(0, Vec::len);
    let measure = chosen(settings, "thresholdMeasurement");
    let loud = (0..frames).step_by(block).map(|start| {
        let stretch = |x: &Vec<f32>| level(&x[start..frames.min(start + block)], measure);
        audio.iter().map(stretch).fold(0.0, f64::max) > threshold
    });
    let loud: Vec<bool> = loud.collect();
    let shortest = number(settings, "minimumSilenceDuration");
    let mut sounds: Vec<(f64, f64)> = Vec::new();
    let mut at = 0;
    for stretch in loud.chunk_by(|a, b| a == b) {
        let start = at as f64 * BLOCK;
        at += stretch.len();
        let end = (at as f64 * BLOCK).min(frames as f64 / rate);
        match (stretch[0], sounds.last_mut()) {
            (true, Some(last)) if start - last.1 < shortest => last.1 = end,
            (true, _) => sounds.push((start, end)),
            _ => {}
        }
    }
    sounds
}

fn level(samples: &[f32], measure: &str) -> f64 {
    let count = samples.len().max(1) as f64;
    let sizes = samples.iter().map(|x| f64::from(x.abs()));
    match measure {
        "average-level" => sizes.sum::<f64>() / count,
        "rms-level" => (sizes.map(|x| x * x).sum::<f64>() / count).sqrt(),
        _ => sizes.fold(0.0, f64::max),
    }
}

/// Label spans: joins close sounds, adds leading/trailing silence.
fn spaced(sounds: Vec<(f64, f64)>, settings: &Json, span: (f64, f64)) -> Vec<(f64, f64)> {
    let interval = number(settings, "minimumLabelInterval");
    let mut joined: Vec<(f64, f64)> = Vec::new();
    for (start, end) in sounds {
        match joined.last_mut() {
            Some(last) if start - last.0 < interval => last.1 = end,
            _ => joined.push((start, end)),
        }
    }
    let leading = number(settings, "maximumLeadingSilence");
    let trailing = number(settings, "maximumTrailingSilence");
    let widened: Vec<_> = (0..joined.len())
        .map(|index| {
            let before = index.checked_sub(1).map_or(span.0, |at| joined[at].1);
            let after = joined.get(index + 1).map_or(span.1, |next| next.0);
            let (start, end) = joined[index];
            ((start - leading).max(before), (end + trailing).min(after))
        })
        .collect();
    match chosen(settings, "labelType") {
        "point-before-sound" => widened.iter().map(|(start, _)| (*start, *start)).collect(),
        "point-after-sound" => widened.iter().map(|(_, end)| (*end, *end)).collect(),
        "region-between-sounds" => widened.windows(2).map(|w| (w[0].1, w[1].0)).collect(),
        _ => widened,
    }
}

/// Numbers the first # run: `index` + the digits after it (or 1), zero-padded.
fn numbered(text: &str, index: usize) -> String {
    let Some(first) = text.find('#') else {
        return text.into();
    };
    let digits = text[first..].chars().take_while(|c| *c == '#').count();
    let rest = &text[first + digits..];
    let from: String = rest.chars().take_while(char::is_ascii_digit).collect();
    let count = from.parse().unwrap_or(1) + index;
    let after = &rest[from.len()..];
    format!("{}{count:0digits$}{after}", &text[..first])
}
