//! The Effect menu and effect dialogs with presets, preview and Repeat Last Effect, starting with
//! Amplify (audio.effects), Noise Reduction (audio.noise-reduction) and the Analyze menu's
//! Measure RMS (audio.measure-rms).
//! Then repair effects, Noise Gate, more analyzers and Regular Interval Labels.

mod amplify;
mod analyzers;
mod contrast;
mod curve_field;
mod dialog;
mod fields;
mod label_sounds;
mod measure_rms;
#[cfg(test)]
mod measure_rms_tests;
mod noise_gate;
mod noise_reduction;
#[cfg(test)]
mod noise_reduction_tests;
mod plot_spectrum;
mod realtime;
mod realtime_panel;
mod regular_labels;
mod restoration;
#[cfg(test)]
mod tests;

pub use contrast::{ContrastWindow, NAME as CONTRAST};
pub use dialog::EffectDialog;
pub use measure_rms::NAME as MEASURE_RMS;
pub use plot_spectrum::{FrequencyWindow, NAME as PLOT_SPECTRUM};
pub use realtime::REALTIME_COMMANDS;
pub use realtime_panel::{editing_realtime, realtime_panel};

use crate::model::effect::{self, Effect};
use crate::model::{presets, project::Project, session::Command};
use crate::shared::json::Json;

pub const COMMANDS: [Command; 18] = [
    Command::applies(&amplify::AMPLIFY),
    Command::applies(&noise_reduction::NOISE_REDUCTION),
    Command::applies(&restoration::CLIP_FIX),
    Command::applies(&restoration::CLICK_REMOVAL),
    Command::applies(&restoration::REPAIR),
    Command::applies(&noise_gate::NOISE_GATE),
    Command::applies(&analyzers::FIND_CLIPPING),
    Command::applies(&analyzers::BEAT_FINDER),
    Command::applies(&label_sounds::LABEL_SOUNDS),
    Command::applies(&regular_labels::REGULAR_INTERVAL_LABELS),
    Command::new(
        "effect.get-noise-profile",
        noise_reduction::get_noise_profile,
    ),
    Command::new("effect.repeat-last", repeat_last),
    Command::new("analyze.measure-rms", measure_rms::measure_rms),
    Command::new("analyze.contrast-foreground", contrast::foreground),
    Command::new("analyze.contrast-background", contrast::background),
    Command::new("analyze.contrast-reset", contrast::reset),
    Command::on_effect("effect.settings", settings),
    Command::on_effect("effect.save-preset", save_preset),
];

/// Applies the last effect again to the selection with the same settings, as Repeat Last Effect
/// does; before any effect, nothing changes.
fn repeat_last(project: &mut Project, _: &Json) -> Result<Json, String> {
    let Some((effect, settings)) = project.effects.last.clone() else {
        return Ok(Json::Null);
    };
    effect::apply(project, effect, &settings)
}

/// The values the effect's dialog shows as it opens on the selection, then after choosing the
/// preset and typing the settings `args` gives; changes nothing but the selection, which takes
/// all audio first while Select all audio if selection required asks for it, as opening does.
fn settings(project: &mut Project, effect: &'static Effect, args: &Json) -> Result<Json, String> {
    effect.needs_audio(project)?;
    effect.select_audio(project);
    let preset = args.get("preset").and_then(Json::as_str);
    let presets = presets::presets(effect.command, effect.factory);
    if let Some(name) = preset.filter(|name| presets.iter().all(|(kept, _)| kept != name)) {
        return Err(format!("{name} is not a preset of {}.", effect.name));
    }
    let typed = args.get("settings").unwrap_or(&Json::Null);
    Ok(effect.settings(project, preset, typed))
}

/// Saves the settings `args` gives as the effect's user preset of the name it gives, as Save
/// Preset's OK does; a setting left out keeps the value the dialog opens with.
fn save_preset(
    project: &mut Project,
    effect: &'static Effect,
    args: &Json,
) -> Result<Json, String> {
    let name = args.get("name").and_then(Json::as_str).map(str::trim);
    let name = name.filter(|name| !name.is_empty());
    let name = name.ok_or("A preset needs a name.")?;
    let typed = args.get("settings").unwrap_or(&Json::Null);
    let settings = effect.settings(project, None, typed);
    presets::keep_preset(effect.command, name, Some(effect.kept(&settings)));
    Ok(Json::Null)
}
