//! Auto Duck (audio.auto-duck).

use crate::model::effect::{Effect, Field, Process, number};
use crate::model::{process::by_channel, process::selected_audio, project::Track};
use crate::shared::{dynamics::gain, json::Json};

const RMS_WINDOW: usize = 100;
const LONGEST: f64 = f32::MAX as f64;

pub(super) const NO_CONTROL: &str =
    "Auto Duck needs a control track which must be placed below the selected track(s).";

const OUTER_DOWN: &str = "outerFadeDownLength";
const OUTER_UP: &str = "outerFadeUpLength";

const fn length(arg: &'static str, label: &'static str) -> Field {
    Field::number(arg, label, (0.0, 3.0)).at(0.5).plain()
}

pub const AUTO_DUCK: Effect = Effect {
    fields: &[
        Field::number("duckAmount", "Duck amount (dB)", (-24.0, 0.0))
            .at(-12.0)
            .plain(),
        Field::number("maximumPause", "Maximum pause (seconds)", (0.0, LONGEST))
            .at(1.0)
            .plain(),
        length(OUTER_DOWN, "Outer fade down length (seconds)"),
        length(OUTER_UP, "Outer fade up length (seconds)"),
        length("innerFadeDownLength", "Inner fade down length (seconds)"),
        length("innerFadeUpLength", "Inner fade up length (seconds)"),
        Field::number("threshold", "Threshold (dB)", (-100.0, 0.0))
            .at(-30.0)
            .plain(),
    ],
    unready: |project| {
        let missing = control(&project.tracks).is_none();
        missing.then(|| NO_CONTROL.into())
    },
    ..Effect::immediate(
        "Auto Duck",
        "effect.auto-duck",
        "Volume and Compression",
        Process::Tracks(duck),
    )
};

fn control(tracks: &[Track]) -> Option<usize> {
    let below = tracks.iter().rposition(|track| track.selected)? + 1;
    let audio = tracks.get(below)?.labels.is_none();
    audio.then_some(below)
}

/// Ducks while the track below is loud; returns `end`.
fn duck(tracks: &mut [Track], (start, end): (f64, f64), settings: &Json) -> f64 {
    let Some(control) = control(tracks) else {
        return end;
    };
    let heard = (
        start + number(settings, OUTER_DOWN),
        end - number(settings, OUTER_UP),
    );
    let regions = loud_regions(&tracks[control], heard, settings);
    for track in tracks.iter_mut().filter(|track| track.audio_selected()) {
        let spans = regions.iter().map(|(a, b)| (a.max(start), b.min(end)));
        for span in spans.filter(|(from, to)| from < to) {
            by_channel(track, span, |audio, rate| ducked(audio, settings, rate));
        }
    }
    end
}

/// Loud spans, merged over short pauses, plus outer fades.
fn loud_regions(control: &Track, (start, end): (f64, f64), settings: &Json) -> Vec<(f64, f64)> {
    let rate = control.rate();
    let above = loud(&selected_audio(control, (start, end.max(start))), settings);
    let pause = (number(settings, "maximumPause") * rate).round() as usize;
    let mut regions: Vec<(usize, usize)> = Vec::new();
    for (first, after) in runs(&above) {
        match regions.last_mut() {
            Some(last) if first - last.1 < pause => last.1 = after,
            _ => regions.push((first, after)),
        }
    }
    let time = |frame: usize| start + frame as f64 / rate;
    let widened = |(first, after)| {
        let from = time(first) - number(settings, OUTER_DOWN);
        (from, time(after) + number(settings, OUTER_UP))
    };
    regions.into_iter().map(widened).collect()
}

/// Each frame's trailing RMS over Threshold.
fn loud(audio: &[Vec<f32>], settings: &Json) -> Vec<bool> {
    let threshold = gain(number(settings, "threshold"));
    let channels = audio.len().max(1) as f64;
    let square = |frame: usize| {
        let each = audio.iter().map(|x| f64::from(x[frame]).powi(2));
        each.sum::<f64>() / channels
    };
    let mut sum = 0.0;
    let frames = 0..audio.first().map_or(0, Vec::len);
    frames
        .map(|frame| {
            sum += square(frame) - frame.checked_sub(RMS_WINDOW).map_or(0.0, square);
            (sum.max(0.0) / RMS_WINDOW as f64).sqrt() > threshold
        })
        .collect()
}

/// Half-open runs of true.
fn runs(above: &[bool]) -> Vec<(usize, usize)> {
    let mut at = 0;
    above
        .chunk_by(|a, b| a == b)
        .filter_map(|stretch| {
            let first = at;
            at += stretch.len();
            stretch[0].then_some((first, at))
        })
        .collect()
}

/// By Duck amount, dB fades (inner + outer length) at each end.
fn ducked(audio: &mut [Vec<f32>], settings: &Json, rate: f64) {
    let amount = number(settings, "duckAmount");
    let frames = |outer: &str, inner: &str| {
        let seconds = number(settings, outer) + number(settings, inner);
        (seconds * rate).round().max(1.0)
    };
    let down = amount / frames(OUTER_DOWN, "innerFadeDownLength");
    let up = amount / frames(OUTER_UP, "innerFadeUpLength");
    let length = audio.first().map_or(0, Vec::len);
    for samples in audio {
        for (frame, sample) in samples.iter_mut().enumerate() {
            let fades = (down * frame as f64).max(up * (length - frame) as f64);
            *sample *= gain(fades.max(amount)) as f32;
        }
    }
}
