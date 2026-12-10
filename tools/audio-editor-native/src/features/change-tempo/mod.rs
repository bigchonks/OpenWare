//! Change Tempo, which makes the selection shorter or longer without changing its pitch
//! (audio.change-tempo).

mod paulstretch;
mod sliding_stretch;
#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Process, checked, number, set};
use crate::model::{process::Audio, project::Project, session::Command};
use crate::shared::{json::Json, time_stretch::stretch};
use openware_native::text::t_with;

/// The slowest and fastest tempos, as multiples: Percent Change from -95 to 400.
const TEMPOS: (f64, f64) = (0.05, 5.0);

/// The tempo Beats per minute from opens with.
const BEATS_PER_MINUTE: f64 = 120.0;

/// Change Tempo, in Effect > Pitch and Tempo; its dialog applies it.
pub const CHANGE_TEMPO: Effect = Effect {
    fields: &[
        Field::number("percentChange", "Percent Change", (-95.0, 400.0)),
        Field::number("beatsPerMinuteFrom", "Beats per minute from", (1.0, 1000.0))
            .at(BEATS_PER_MINUTE)
            .plain(),
        Field::number("beatsPerMinuteTo", "Beats per minute to", (1.0, 5000.0)).following(),
        Field::number("lengthTo", "Length (seconds) to", (0.0, 1e7)).following(),
        Field::switch(
            "useHighQualityStretching",
            "Use high quality stretching (slow)",
        ),
    ],
    opening: |project, settings| follow(project, settings, "percentChange"),
    follow,
    note: Some(length_from),
    ..Effect::immediate(
        "Change Tempo",
        "effect.change-tempo",
        "Pitch and Tempo",
        Process::Reshape(change_tempo),
    )
};

pub const COMMANDS: [Command; 3] = [
    Command::applies(&CHANGE_TEMPO),
    Command::applies(&sliding_stretch::SLIDING_STRETCH),
    Command::applies(&paulstretch::PAULSTRETCH),
];

/// How many seconds the selection lasts.
fn seconds(project: &Project) -> f64 {
    let selection = &project.selection;
    selection.end - selection.start
}

/// What the dialog shows below the settings: how many seconds the selection lasts now.
fn length_from(project: &Project, _: &Json) -> String {
    let seconds = format!("{:.3}", seconds(project));
    t_with("Length (seconds) from: {seconds}", &[("seconds", &seconds)])
}

/// Brings the other settings into step with the one `typed`: Percent Change, the tempo to change
/// to from the tempo to change from, and the new length each give the new tempo as a multiple.
fn follow(project: &Project, settings: &mut Json, typed: &str) {
    let tempo = match typed {
        "beatsPerMinuteTo" => number(settings, typed) / number(settings, "beatsPerMinuteFrom"),
        "lengthTo" => seconds(project) / number(settings, typed),
        _ => 1.0 + number(settings, "percentChange") / 100.0,
    };
    let tempo = if tempo.is_nan() {
        1.0
    } else {
        tempo.clamp(TEMPOS.0, TEMPOS.1)
    };
    let from = number(settings, "beatsPerMinuteFrom");
    let percent = Json::Number((tempo - 1.0) * 100.0);
    set(settings, "percentChange", percent);
    set(settings, "beatsPerMinuteTo", Json::Number(from * tempo));
    set(settings, "lengthTo", Json::Number(seconds(project) / tempo));
}

/// The selection played at the new tempo, as many times shorter as Percent Change makes it
/// faster, at the same pitch.
fn change_tempo(audio: Audio, settings: &Json, _: f64) -> Audio {
    let frames = audio.first().map_or(0, Vec::len) as f64;
    let tempo = 1.0 + number(settings, "percentChange") / 100.0;
    let fine = checked(settings, "useHighQualityStretching");
    stretch(&audio, (frames / tempo).round() as usize, fine)
}
