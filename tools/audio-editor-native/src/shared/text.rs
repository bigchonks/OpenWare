//! The names the model gives in English, in the language the editor is shown in (docs/languages.md).
//! The catalogs in `locales` are keyed by the English text, so a name the model gives, such as a
//! command's, an effect's or a setting's, which the headless session answers with, is its own key.
//! The interface shows such a name through `translate` and its own words through
//! `openware_native::text::t`.

use crate::shared::json::Json;
use openware_native::text::{t, t_with};
use std::collections::HashSet;
use std::fmt::Display;
use std::sync::OnceLock;

/// The source catalog, whose keys are the names the interface can show in another language.
const SOURCE: &str = include_str!("../../locales/en.json");

/// The texts the model makes from other names or values, such as Repeat Amplify from Amplify or
/// the History window's Imported tone.wav, each with a place where the other goes. The more
/// particular come before the more general.
const COMPOSED: [&str; 36] = [
    "Repeat {name}",
    "Undo {name}",
    "Redo {name}",
    "Generated {name}",
    "Applied effect: {name}",
    "Applied analyzer: {name}",
    "Applied macro {name}",
    "Tracks sorted {name}",
    "Aligned tracks: {name}",
    "Imported labels from {file}",
    "Imported MIDI from {file}",
    "Imported sample data from {file}",
    "Imported {file}",
    "Renamed a clip to {name}",
    "Renamed '{old}' to '{name}'",
    "Added label '{text}'",
    "Moved clips by {seconds} seconds",
    "Deleted {seconds} seconds at t={start}",
    "Removed track '{name}'",
    "Moved '{name}' to place {place}",
    "Swapped the channels of '{name}'",
    "Split '{name}' into mono tracks",
    "Joined '{first}' and '{second}' into a stereo track",
    "Changed '{name}' to Instrument {number}",
    "Changed '{name}' to {format}",
    "Resampled the selected tracks to {rate} Hz",
    "Rendered the selected tracks into '{name}'",
    "Modified label '{text}'",
    "Moved the notes of {name} by an octave",
    "Set the clip's pitch to {pitch} and its speed to {speed}%",
    "{app} is not an installed app that opens {file}.",
    "{app} could not be started: {error}",
    "{name} is not a readable audio file.",
    "{name} holds no audio with these settings.",
    "{name} cannot be read.",
    "{path} cannot be written: {error}",
];

/// The keys of the source catalog.
fn keys() -> &'static HashSet<String> {
    static KEYS: OnceLock<HashSet<String>> = OnceLock::new();
    KEYS.get_or_init(|| match Json::parse(SOURCE) {
        Ok(Json::Object(members)) => members.into_iter().map(|(key, _)| key).collect(),
        _ => HashSet::new(),
    })
}

/// The fixed parts of `template` and the names of the places between them, in order.
fn parts(template: &str) -> (Vec<&str>, Vec<&str>) {
    let mut fixed = Vec::new();
    let mut places = Vec::new();
    let mut rest = template;
    while let Some((before, after)) = rest.split_once('{') {
        let Some((place, after)) = after.split_once('}') else {
            break;
        };
        fixed.push(before);
        places.push(place);
        rest = after;
    }
    fixed.push(rest);
    (fixed, places)
}

/// What fills each place of `template` to make `text`, if `template` makes it: the fixed parts
/// must open, close and come between the places as they do in `template`.
fn filling<'a>(text: &'a str, template: &str) -> Option<Vec<&'a str>> {
    let (fixed, places) = parts(template);
    if places.is_empty() {
        return None;
    }
    let (first, last) = (fixed.first()?, fixed.last()?);
    let mut rest = text.strip_prefix(first)?.strip_suffix(last)?;
    let mut filled = Vec::new();
    for between in &fixed[1..fixed.len() - 1] {
        let (value, after) = rest.split_once(between)?;
        filled.push(value);
        rest = after;
    }
    filled.push(rest);
    let whole = filled.len() == places.len() && filled.iter().all(|value| !value.is_empty());
    whole.then_some(filled)
}

/// `name`, a name the model gives in English such as a command's in a menu, in the language the
/// editor is shown in. A text the model makes from another name, such as Repeat Amplify, is
/// shown with the other name translated in turn. A name the catalog does not have, such as a
/// track's, stays as it is.
pub fn translate(name: &str) -> String {
    if keys().contains(name) {
        return t(name);
    }
    let made = COMPOSED
        .iter()
        .find_map(|template| Some((*template, filling(name, template)?)));
    match made {
        Some((template, filled)) => fill(template, &filled),
        None => name.to_string(),
    }
}

/// `template` in the language the editor is shown in, with each place given its value of
/// `filled`, translated where the catalog has it.
fn fill(template: &str, filled: &[&str]) -> String {
    let (_, places) = parts(template);
    let shown: Vec<String> = filled.iter().map(|value| translate(value)).collect();
    let values: Vec<(&str, &dyn Display)> = places
        .iter()
        .zip(&shown)
        .map(|(place, value)| (*place, value as &dyn Display))
        .collect();
    t_with(template, &values)
}

/// A place in the menus written in English, such as Edit > Remove Special > Silence Audio, in the
/// language the editor is shown in, step by step.
pub fn translate_path(path: &str) -> String {
    let steps: Vec<String> = path.split(" > ").map(translate).collect();
    steps.join(" > ")
}

#[cfg(test)]
mod tests {
    use super::{filling, parts};

    #[test]
    fn a_template_splits_into_its_fixed_parts_and_places() {
        let (fixed, places) = parts("Renamed '{old}' to '{name}'");
        assert_eq!(fixed, ["Renamed '", "' to '", "'"]);
        assert_eq!(places, ["old", "name"]);
    }

    #[test]
    fn a_text_a_template_makes_gives_what_fills_its_places() {
        let renamed = filling("Renamed 'a' to 'b c'", "Renamed '{old}' to '{name}'");
        assert_eq!(renamed, Some(vec!["a", "b c"]));
        assert_eq!(
            filling("Repeat Amplify", "Repeat {name}"),
            Some(vec!["Amplify"])
        );
        assert_eq!(filling("Repeat ", "Repeat {name}"), None);
        assert_eq!(filling("Imported x.wav", "Imported MIDI from {file}"), None);
    }
}
