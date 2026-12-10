//! The user presets of each effect, which Save Preset makes and Presets and settings offers, kept
//! between sessions in the settings.

use crate::model::settings;
use crate::shared::json::Json;

/// The setting that holds them: an object keyed by each effect's command, of presets keyed by name.
const USER_PRESETS: &str = "userPresets";

fn every_effect() -> Vec<(String, Json)> {
    let text = settings::load(USER_PRESETS).unwrap_or_default();
    match Json::parse(&text) {
        Ok(Json::Object(effects)) => effects,
        _ => Vec::new(),
    }
}

/// The user presets of the effect `command` in the order saved, each its name and settings.
pub fn user_presets(command: &str) -> Vec<(String, Json)> {
    let mut effects = every_effect().into_iter();
    match effects.find(|(effect, _)| effect == command) {
        Some((_, Json::Object(presets))) => presets,
        _ => Vec::new(),
    }
}

/// User presets of the effect `command`, then the `factory` ones.
pub fn presets(command: &str, factory: fn() -> Vec<(&'static str, Json)>) -> Vec<(String, Json)> {
    let factory = factory().into_iter();
    let factory = factory.map(|(name, values)| (name.to_string(), values));
    user_presets(command).into_iter().chain(factory).collect()
}

/// Saves `values` as the user preset `name` of the effect `command`, in place of one of that name;
/// without values, deletes that preset.
pub fn keep_preset(command: &str, name: &str, values: Option<Json>) {
    let mut presets = user_presets(command);
    presets.retain(|(kept, _)| kept != name);
    presets.extend(values.map(|values| (name.to_string(), values)));
    let mut effects = every_effect();
    effects.retain(|(effect, _)| effect != command);
    effects.push((command.to_string(), Json::Object(presets)));
    settings::save(USER_PRESETS, &Json::Object(effects).to_string());
}
