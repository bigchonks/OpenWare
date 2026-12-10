//! Realtime effects (audio.realtime-effects): per-track live effect stacks, not applied to audio.

use crate::model::effect::{Effect, Process};
use crate::model::{mixing::Live, project::Project, session::Command};
use crate::shared::json::{Json, switched};

pub const REALTIME_COMMANDS: [Command; 8] = [
    Command::new("track.effects", effects_panel),
    Command::new("effect.add-realtime", add_realtime),
    Command::on_effect("realtime.add", add),
    Command::new("realtime.settings", settings),
    Command::new("realtime.enabled", enabled),
    Command::new("realtime.remove", remove),
    Command::new("realtime.move", move_effect),
    Command::new("realtime.enable-all", enable_all),
];

/// Toggles the side panel on the track `args` names, else the focused one (Effects button).
fn effects_panel(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = audio_track(project, project.chosen_track(args)?)?;
    let panel = &mut project.view.effects_panel;
    *panel = (*panel != Some(index)).then_some(index);
    Ok(Json::Null)
}

/// Effect > Add Realtime Effects: opens the side panel on the focused, else first selected, track.
fn add_realtime(project: &mut Project, _: &Json) -> Result<Json, String> {
    let selected = project.tracks.iter().position(|track| track.selected);
    let index = project.focused().or(selected);
    let index = index.ok_or("Select a track to add realtime effects to.")?;
    project.view.effects_panel = Some(audio_track(project, index)?);
    Ok(Json::Null)
}

/// `index` if an audio track's; only those have realtime effects.
fn audio_track(project: &Project, index: usize) -> Result<usize, String> {
    match project.tracks.get(index).map(|track| &track.labels) {
        Some(None) => Ok(index),
        _ => Err("Only an audio track has realtime effects.".to_string()),
    }
}

/// The track `args` names, else the side panel's.
fn shown(project: &Project, args: &Json) -> Result<usize, String> {
    let index = match args.get("track") {
        Some(_) => project.chosen_track(args)?,
        None => (project.view.effects_panel).ok_or("Open a track's realtime effects first.")?,
    };
    audio_track(project, index)
}

/// The track and stack index of the effect `args` names.
fn chosen(project: &Project, args: &Json) -> Result<(usize, usize), String> {
    let index = shown(project, args)?;
    let count = project.tracks[index].realtime.effects.len();
    let at = args.get("effect").and_then(Json::as_index);
    let problem = || "There is no such effect in the stack.".to_string();
    at.filter(|at| *at < count)
        .map(|at| (index, at))
        .ok_or_else(problem)
}

/// Whether `effect` can run live: it changes given samples without moving them.
pub(super) fn runs_live(effect: &Effect) -> bool {
    matches!(
        effect.process,
        Process::Samples(_) | Process::Channel(_) | Process::Channels(_)
    )
}

/// Records a stack change on track `index` as history step `name`.
fn changed(project: &mut Project, (name, index): (&str, usize)) -> Result<Json, String> {
    let track = project.tracks[index].name.clone();
    project.push_step(name, format!("{name} on {track}"));
    Ok(Json::Null)
}

/// Appends `effect` to the stack, with `args` settings over its defaults.
fn add(project: &mut Project, effect: &'static Effect, args: &Json) -> Result<Json, String> {
    let index = shown(project, args)?;
    if !runs_live(effect) {
        return Err(format!("{} cannot run as a realtime effect.", effect.name));
    }
    let mut settings = effect.defaults();
    effect.type_in(
        project,
        &mut settings,
        args.get("settings").unwrap_or(&Json::Null),
    );
    let live = Live {
        effect,
        settings,
        enabled: true,
    };
    project.tracks[index].realtime.effects.push(live);
    changed(project, ("Add Effect", index))
}

/// Types `args` settings into a stack effect, as its dialog's Apply does.
fn settings(project: &mut Project, args: &Json) -> Result<Json, String> {
    let (index, at) = chosen(project, args)?;
    let live = &project.tracks[index].realtime.effects[at];
    let (effect, mut settings) = (live.effect, live.settings.clone());
    effect.type_in(
        project,
        &mut settings,
        args.get("settings").unwrap_or(&Json::Null),
    );
    project.tracks[index].realtime.effects[at].settings = settings;
    changed(project, ("Effect Settings", index))
}

/// Turns a stack effect on or off (its Enabled toggle).
fn enabled(project: &mut Project, args: &Json) -> Result<Json, String> {
    let (index, at) = chosen(project, args)?;
    let live = &mut project.tracks[index].realtime.effects[at];
    live.enabled = switched(args, live.enabled);
    changed(project, ("Enable Effect", index))
}

fn remove(project: &mut Project, args: &Json) -> Result<Json, String> {
    let (index, at) = chosen(project, args)?;
    project.tracks[index].realtime.effects.remove(at);
    changed(project, ("Remove Effect", index))
}

/// Moves a stack effect to index `to`, as dragging it does.
fn move_effect(project: &mut Project, args: &Json) -> Result<Json, String> {
    let (index, at) = chosen(project, args)?;
    let to = args.get("to").and_then(Json::as_index);
    let to = to.ok_or("Give the place to move the effect to.")?;
    let effects = &mut project.tracks[index].realtime.effects;
    let live = effects.remove(at);
    effects.insert(to.min(effects.len()), live);
    changed(project, ("Move Effect", index))
}

/// Turns the whole stack off or on (Enable effects).
fn enable_all(project: &mut Project, args: &Json) -> Result<Json, String> {
    let index = shown(project, args)?;
    let stack = &mut project.tracks[index].realtime;
    stack.off = !switched(args, !stack.off);
    changed(project, ("Enable Effects", index))
}
