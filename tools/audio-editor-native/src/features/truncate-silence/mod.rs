//! Truncate Silence, which shortens the silent stretches in the selection: to a length, or by
//! compressing what is longer than the shortest silence acted on (audio.truncate-silence).

#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Process, checked, number};
use crate::model::{process::selected_audio, project::Track, session::Command};
use crate::shared::json::Json;

/// Action: what happens to each silence found.
const ACTION: Field = Field::choice(
    "action",
    "Action",
    &[
        ("Truncate Detected Silence", "truncate"),
        ("Compress Excess Silence", "compress"),
    ],
);

/// Truncate Silence, in Effect > Special; its dialog applies it.
pub const TRUNCATE_SILENCE: Effect = Effect {
    fields: &[
        Field::number("threshold", "Threshold (dB)", (-80.0, -20.0))
            .at(-20.0)
            .plain(),
        Field::number("duration", "Duration (seconds)", (0.1, 10_000.0))
            .at(0.5)
            .plain(),
        ACTION,
        Field::number("truncateTo", "Truncate to (seconds)", (0.0, 10_000.0))
            .at(0.5)
            .plain(),
        Field::number("compressTo", "Compress to (%)", (0.0, 99.9))
            .at(50.0)
            .plain(),
        Field::switch(
            "truncateTracksIndependently",
            "Truncate tracks independently",
        ),
    ],
    enables,
    ..Effect::immediate(
        "Truncate Silence",
        "effect.truncate-silence",
        "Special",
        Process::Tracks(truncate),
    )
};

pub const COMMANDS: [Command; 1] = [Command::applies(&TRUNCATE_SILENCE)];

/// True when `settings` choose Compress Excess Silence over Truncate Detected Silence.
fn compressing(settings: &Json) -> bool {
    settings.get(ACTION.arg).and_then(Json::as_str) == Some("compress")
}

/// Truncate to (seconds) is only for Truncate Detected Silence, and Compress to (%) only for
/// Compress Excess Silence.
fn enables(settings: &Json, arg: &str) -> bool {
    match arg {
        "truncateTo" => !compressing(settings),
        "compressTo" => compressing(settings),
        _ => true,
    }
}

/// Shortens the silences of the selected tracks among `tracks` from `start` to `end`: each on
/// its own while they are truncated independently, else only the silence common to all of them.
/// Gives where the selection ends after, on the track where it ends latest.
fn truncate(tracks: &mut [Track], span: (f64, f64), settings: &Json) -> f64 {
    let mut selected: Vec<&mut Track> = tracks.iter_mut().filter(|track| track.selected).collect();
    if !checked(settings, "truncateTracksIndependently") {
        return shorten(&mut selected, span, settings);
    }
    let ends = selected
        .into_iter()
        .map(|track| shorten(&mut [track], span, settings));
    ends.fold(span.0, f64::max)
}

/// Removes from each of `tracks` the time where their silences from `start` to `end` are cut
/// short, and gives where the selection ends after.
fn shorten(tracks: &mut [&mut Track], (start, end): (f64, f64), settings: &Json) -> f64 {
    let cuts = cuts(tracks, (start, end), settings);
    for track in tracks.iter_mut() {
        cuts.iter()
            .rev()
            .for_each(|&(from, to)| track.clear(from, to));
    }
    end - cuts.iter().map(|(from, to)| to - from).sum::<f64>()
}

/// The stretches of time, earliest first, that shortening the silences of `tracks` from `start`
/// to `end` removes: the middle of each silence, leaving as much of it as the action keeps.
fn cuts(tracks: &[&mut Track], (start, end): (f64, f64), settings: &Json) -> Vec<(f64, f64)> {
    let Some(rate) = tracks.first().map(|track| track.rate()) else {
        return Vec::new();
    };
    let mut quiet = vec![true; ((end - start) * rate).round() as usize];
    let level = 10_f64.powf(number(settings, "threshold") / 20.0) as f32;
    for track in tracks {
        let audio = selected_audio(track, (start, end));
        let scale = track.rate() / rate;
        let loud = |frame: usize| {
            let at = (frame as f64 * scale) as usize;
            audio
                .iter()
                .any(|samples| samples.get(at).is_some_and(|sample| sample.abs() >= level))
        };
        quiet
            .iter_mut()
            .enumerate()
            .for_each(|(frame, quiet)| *quiet &= !loud(frame));
    }
    let shortest = (number(settings, "duration") * rate).round() as usize;
    let cut = |(from, to): (usize, usize)| {
        let kept = kept(to - from, shortest, settings, rate);
        let (from, to) = (from + kept.div_ceil(2), to - kept / 2);
        (start + from as f64 / rate, start + to as f64 / rate)
    };
    silences(&quiet, shortest).into_iter().map(cut).collect()
}

/// How many frames of a silence `run` frames long the action keeps: Truncate to (seconds) at
/// most, or `shortest` and Compress to (%) of the rest.
fn kept(run: usize, shortest: usize, settings: &Json, rate: f64) -> usize {
    let kept = if compressing(settings) {
        shortest as f64 + (run - shortest) as f64 * number(settings, "compressTo") / 100.0
    } else {
        (number(settings, "truncateTo") * rate).min(run as f64)
    };
    kept.round() as usize
}

/// The runs of `quiet` frames at least `shortest` long, each its first frame and the frame after
/// its last.
fn silences(quiet: &[bool], shortest: usize) -> Vec<(usize, usize)> {
    let mut runs = Vec::new();
    let mut from = 0;
    for (frame, quiet) in quiet.iter().chain([&false]).enumerate() {
        if *quiet {
            continue;
        }
        if frame - from >= shortest.max(1) {
            runs.push((from, frame));
        }
        from = frame + 1;
    }
    runs
}
