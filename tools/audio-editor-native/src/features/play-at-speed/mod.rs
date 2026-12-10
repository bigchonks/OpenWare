//! Playing faster or slower without changing the audio (audio.play-at-speed).

#[cfg(test)]
mod tests;

use crate::model::{project::Project, session::Command, session::Request};
use crate::shared::json::Json;
use eframe::egui::Ui;
use openware_native::text::t;
use openware_native::{icons, ui};

pub const COMMANDS: [Command; 3] = [
    Command::new("transport.playback-speed", set_speed),
    Command::new("transport.play-at-speed", play_at_speed),
    Command::new("transport.play-at-speed-once", play_at_speed_once),
];

/// Sets the Playback speed that Play-at-Speed plays at.
fn set_speed(project: &mut Project, args: &Json) -> Result<Json, String> {
    let speed = args.get("speed").and_then(Json::as_f64);
    let speed = speed.filter(|speed| (0.01..=3.0).contains(speed));
    project.transport.speed = speed.ok_or("Playback speed is from 0.01 to 3.")?;
    Ok(Json::Null)
}

/// Plays as transport.play does at the Playback speed, leaving the audio as it is; while playing
/// or paused, stops.
fn play_at_speed(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.play(project.transport.speed);
    Ok(Json::Null)
}

/// Plays as transport.play-at-speed does but once, even while looping is on.
fn play_at_speed_once(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.play_once(project.transport.speed);
    Ok(Json::Null)
}

/// The Play-at-Speed toolbar: the Play-at-Speed button, which plays once with Shift held, and the
/// Playback speed slider; the command one of them asks for.
pub fn toolbar(ui: &mut Ui, project: &Project) -> Option<Request> {
    let once = ui.input(|input| input.modifiers.shift);
    let pressed = ui::icon_button(ui, icons::FAST_FORWARD, &t("Play-at-Speed"), None).clicked();
    let play = ["transport.play-at-speed", "transport.play-at-speed-once"][usize::from(once)];
    let mut speed = project.transport.speed;
    let name = t("Playback speed");
    let slider = ui::Slider::new(&name, &mut speed, 0.01..=3.0).step(0.01);
    let changed = slider.show(ui).changed();
    ui.label(format!("{speed:.2}x"));
    let args = Json::object([("speed", Json::Number(speed))]);
    let set = changed.then_some(("transport.playback-speed", args));
    pressed.then_some((play, Json::Null)).or(set)
}
