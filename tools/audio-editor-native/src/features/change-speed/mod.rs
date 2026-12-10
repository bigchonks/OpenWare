//! Change Speed and Pitch, which plays the selection faster or slower, like a tape or a record,
//! so that it gets shorter or longer and its pitch rises or falls with it (audio.change-speed).

#[cfg(test)]
mod tests;

use crate::model::effect::{Effect, Field, Process, number, set};
use crate::model::{project::Project, session::Command};
use crate::shared::{json::Json, resample::resample, time::format_time};
use openware_native::text::t_with;

/// The slowest and fastest speeds, as multiples: Percent Change from -99 to 400.
const SPEEDS: (f64, f64) = (0.01, 5.0);

/// The record speeds Standard Vinyl rpm offers, by their options, with n/a for none.
const VINYL: [(&str, &str); 4] = [
    ("33 1/3", "33 1/3"),
    ("45", "45"),
    ("78", "78"),
    ("n/a", "n/a"),
];

/// The revolutions per minute of the record speeds in VINYL, in its order; n/a has none.
const RPM: [f64; 3] = [100.0 / 3.0, 45.0, 78.0];

const FROM: Field = Field::choice("standardVinylRpmFrom", "Standard Vinyl rpm from", &VINYL);
const TO: Field = Field::choice("standardVinylRpmTo", "Standard Vinyl rpm to", &VINYL).at(3.0);

/// Change Speed and Pitch, in Effect > Pitch and Tempo; its dialog applies it.
pub const CHANGE_SPEED: Effect = Effect {
    fields: &[
        Field::number("speedMultiplier", "Speed Multiplier", SPEEDS)
            .at(1.0)
            .following(),
        Field::number("percentChange", "Percent Change", (-99.0, 400.0)),
        FROM,
        TO,
        Field::time("newLength", "New Length").following(),
    ],
    opening: |project, settings| set(settings, "newLength", Json::Number(length(project))),
    follow,
    note: Some(current_length),
    ..Effect::immediate(
        "Change Speed and Pitch",
        "effect.change-speed",
        "Pitch and Tempo",
        Process::Reshape(change_speed),
    )
};

pub const COMMANDS: [Command; 1] = [Command::applies(&CHANGE_SPEED)];

/// The selection's length, in seconds.
fn length(project: &Project) -> f64 {
    project.selection.end - project.selection.start
}

/// What the dialog shows below the settings: how long the selection lasts now.
fn current_length(project: &Project, _: &Json) -> String {
    let length = format_time(length(project));
    t_with("Current Length: {length}", &[("length", &length)])
}

/// Brings the other settings into step with the one `typed`: Speed Multiplier, Percent Change and
/// New Length each give the speed, as does a record speed to change from and to; the record speed
/// to change to then follows the speed, or reads n/a when no record speed matches it.
fn follow(project: &Project, settings: &mut Json, typed: &str) {
    let current = number(settings, "speedMultiplier");
    let speed = match typed {
        "speedMultiplier" => current,
        "percentChange" => 1.0 + number(settings, typed) / 100.0,
        "newLength" => length(project) / number(settings, typed),
        _ => vinyl(settings).unwrap_or(current),
    };
    let speed = speed.clamp(SPEEDS.0, SPEEDS.1);
    set(settings, "speedMultiplier", Json::Number(speed));
    set(
        settings,
        "percentChange",
        Json::Number((speed - 1.0) * 100.0),
    );
    set(settings, "newLength", Json::Number(length(project) / speed));
    if typed != TO.arg && typed != FROM.arg {
        set(settings, TO.arg, matching_rpm(settings, speed));
    }
}

/// The record speed the selection's record speed to change from and to give, as a multiple,
/// when both are record speeds.
fn vinyl(settings: &Json) -> Option<f64> {
    let rpm = |field: Field| {
        field
            .option_index(settings.get(field.arg)?)
            .and_then(|at| RPM.get(at))
    };
    Some(rpm(TO)? / rpm(FROM)?)
}

/// The option of the record speed that playing a record at the speed to change from `speed`
/// times faster gives, or n/a when none does.
fn matching_rpm(settings: &Json, speed: f64) -> Json {
    let from = settings
        .get(FROM.arg)
        .and_then(|value| FROM.option_index(value));
    let rpm = from.and_then(|at| RPM.get(at)).map(|rpm| rpm * speed);
    let matching = |standard: &f64| rpm.is_some_and(|rpm| (rpm - standard).abs() < 0.01);
    let at = RPM.iter().position(matching).unwrap_or(VINYL.len() - 1);
    TO.option(at)
}

/// The selection played Speed Multiplier times as fast: as many times shorter, and its
/// frequencies as many times higher.
fn change_speed(audio: Vec<Vec<f32>>, settings: &Json, _: f64) -> Vec<Vec<f32>> {
    resample(&audio, 1.0 / number(settings, "speedMultiplier"))
}
