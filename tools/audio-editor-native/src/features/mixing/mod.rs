//! Muting and soloing each track and setting its gain and pan (audio.mixing).

mod panel;
#[cfg(test)]
mod tests;

pub use panel::mix_controls;

use crate::model::{mixing::Mix, project::Project, session::Command};
use crate::shared::json::Json;

pub const COMMANDS: [Command; 11] = [
    Command::new("track.mute", mute),
    Command::new("track.solo", solo),
    Command::new("track.gain", gain),
    Command::new("track.pan", pan),
    Command::new("tracks.mute-all", mute_all),
    Command::new("tracks.unmute-all", unmute_all),
    Command::new("tracks.mute", mute_selected),
    Command::new("tracks.unmute", unmute_selected),
    Command::new("tracks.pan-left", pan_left),
    Command::new("tracks.pan-right", pan_right),
    Command::new("tracks.pan-center", pan_center),
];

/// What `on` in `args` asks for, or without it the opposite of `now`.
fn switch(args: &Json, now: bool) -> bool {
    match args.get("on") {
        Some(Json::Bool(on)) => *on,
        _ => !now,
    }
}

/// The number `args` gives as `name`, kept from `low` to `high`.
fn number(args: &Json, name: &str, (low, high): (f64, f64)) -> Result<f64, String> {
    let value = args.get(name).and_then(Json::as_f64);
    let value = value.ok_or_else(|| format!("The {name} is missing."))?;
    Ok(value.clamp(low, high))
}

/// Mutes or unmutes the track `args` names, as its Mute button does.
fn mute(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = project.chosen_track(args)?;
    let on = switch(args, project.tracks[index].mix.mute);
    change(project, "Mute", |at, _| at == index, |mix| mix.mute = on)
}

/// Solos or unsolos the track `args` names, as its Solo button does; while Preferences sets the
/// Solo button to Simple, soloing a track unsolos every other.
fn solo(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = project.chosen_track(args)?;
    let on = switch(args, project.tracks[index].mix.solo);
    if on && project.solos_one() {
        let others = project.tracks.iter_mut().enumerate();
        let others = others.filter(|(at, _)| *at != index);
        others.for_each(|(_, track)| track.mix.solo = false);
    }
    change(project, "Solo", |at, _| at == index, |mix| mix.solo = on)
}

/// Sets the gain of the track `args` names, from -36 to 36 dB, as its Gain slider does.
fn gain(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = project.chosen_track(args)?;
    let gain = number(args, "gain", (-36.0, 36.0))?;
    change(project, "Gain", |at, _| at == index, |mix| mix.gain = gain)
}

/// Sets the pan of the track `args` names, from -100 (left) to 100 (right), as its Pan slider
/// does.
fn pan(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = project.chosen_track(args)?;
    let pan = number(args, "pan", (-100.0, 100.0))?;
    change(project, "Pan", |at, _| at == index, |mix| mix.pan = pan)
}

fn mute_all(project: &mut Project, _: &Json) -> Result<Json, String> {
    change(
        project,
        "Mute All Tracks",
        |_, _| true,
        |mix| mix.mute = true,
    )
}

fn unmute_all(project: &mut Project, _: &Json) -> Result<Json, String> {
    change(
        project,
        "Unmute All Tracks",
        |_, _| true,
        |mix| mix.mute = false,
    )
}

fn mute_selected(project: &mut Project, _: &Json) -> Result<Json, String> {
    change(project, "Mute Tracks", |_, on| on, |mix| mix.mute = true)
}

fn unmute_selected(project: &mut Project, _: &Json) -> Result<Json, String> {
    change(project, "Unmute Tracks", |_, on| on, |mix| mix.mute = false)
}

fn pan_left(project: &mut Project, _: &Json) -> Result<Json, String> {
    change(project, "Pan Left", |_, on| on, |mix| mix.pan = -100.0)
}

fn pan_right(project: &mut Project, _: &Json) -> Result<Json, String> {
    change(project, "Pan Right", |_, on| on, |mix| mix.pan = 100.0)
}

fn pan_center(project: &mut Project, _: &Json) -> Result<Json, String> {
    change(project, "Pan Center", |_, on| on, |mix| mix.pan = 0.0)
}

/// Changes the mix of each track `picks` chooses, by its index and whether it is selected, as
/// `set` says, as one step named `name`. A Gain or Pan step on the same track as the step just
/// made joins it, as moving a slider further does.
fn change(
    project: &mut Project,
    name: &str,
    picks: impl Fn(usize, bool) -> bool,
    set: impl Fn(&mut Mix),
) -> Result<Json, String> {
    let tracks = project.tracks.iter_mut().enumerate();
    let picked = tracks.filter(|(index, track)| picks(*index, track.selected));
    let names: Vec<String> = picked
        .map(|(_, track)| {
            set(&mut track.mix);
            track.name.clone()
        })
        .collect();
    let description = format!("{name}: {}", names.join(", "));
    match name {
        _ if names.is_empty() => {}
        "Gain" | "Pan" => project.join_step(name, description),
        _ => project.push_step(name, description),
    }
    Ok(Json::Null)
}
