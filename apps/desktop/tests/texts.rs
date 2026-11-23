//! The Suite app's catalogs: every text the source asks for is in the English catalog, and every
//! language has the same texts with the same places.

#![cfg(test)]

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;

use serde_json::Value;

const ROOT: &str = env!("CARGO_MANIFEST_DIR");
/// What a key of the catalog starts with.
const FAMILIES: [&str; 17] = [
    "about.",
    "action.",
    "app.",
    "apps.",
    "channel.",
    "cli.",
    "details.",
    "empty.",
    "facts.",
    "menu.",
    "own.",
    "preferences.",
    "problem.",
    "remove.",
    "row.",
    "search.",
    "section.",
];
const MORE_FAMILIES: [&str; 2] = ["status.", "theme."];

type Catalog = BTreeMap<String, Value>;

fn catalog(code: &str) -> Catalog {
    let file = Path::new(ROOT).join("locales").join(format!("{code}.json"));
    serde_json::from_str(&fs::read_to_string(file).unwrap()).unwrap()
}

fn languages() -> Vec<String> {
    let file = Path::new(ROOT).join("../../packages/tool-sdk/src/languages.json");
    let listed: Value = serde_json::from_str(&fs::read_to_string(file).unwrap()).unwrap();
    let codes = listed["languages"].as_array().unwrap().iter();
    codes
        .map(|language| language["code"].as_str().unwrap().to_owned())
        .collect()
}

/// The places of a text, such as `{name}`.
fn places(text: &str) -> BTreeSet<String> {
    let opened = text.split('{').skip(1);
    opened
        .filter_map(|rest| rest.split_once('}'))
        .map(|(name, _)| name.to_owned())
        .collect()
}

/// A text's forms: the text itself, or each plural form.
fn forms(entry: &Value) -> Vec<&str> {
    match entry {
        Value::String(text) => vec![text.as_str()],
        Value::Object(forms) => forms.values().filter_map(Value::as_str).collect(),
        _ => Vec::new(),
    }
}

fn sources(folder: &Path, found: &mut Vec<String>) {
    for entry in fs::read_dir(folder).unwrap().flatten() {
        let path = entry.path();
        if path.is_dir() {
            sources(&path, found);
        } else if path.extension().is_some_and(|extension| extension == "rs") {
            found.push(fs::read_to_string(path).unwrap());
        }
    }
}

/// The quoted texts of the source that are keys: they start as a family of keys does.
fn keys_in_source() -> BTreeSet<String> {
    let mut files = Vec::new();
    sources(&Path::new(ROOT).join("src"), &mut files);
    let family = |text: &str| {
        FAMILIES
            .iter()
            .chain(&MORE_FAMILIES)
            .any(|start| text.starts_with(start))
    };
    let key = |text: &&str| {
        let plain = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '.' || c == '-';
        family(text) && text.chars().all(plain) && !text.ends_with('.') && !text.ends_with(".json")
    };
    let quoted = files
        .iter()
        .flat_map(|file| file.split('"').skip(1).step_by(2));
    quoted.filter(key).map(str::to_owned).collect()
}

#[test]
fn every_text_the_source_asks_for_is_in_the_english_catalog() {
    let english = catalog("en");
    let missing: Vec<_> = keys_in_source()
        .into_iter()
        .filter(|key| !english.contains_key(key))
        .collect();
    assert!(missing.is_empty(), "not in locales/en.json: {missing:?}");
    for built in [
        "channel.stable",
        "channel.preview",
        "theme.system",
        "theme.light",
        "theme.dark",
        "cli.state.browser",
        "cli.state.available",
        "cli.state.installed",
        "cli.state.update",
        "cli.state.elsewhere",
        "cli.state.withdrawn",
        "cli.done.install",
        "cli.done.update",
        "cli.done.uninstall",
        "cli.done.open",
    ] {
        assert!(english.contains_key(built), "{built}");
    }
}

#[test]
fn the_english_catalog_holds_no_text_the_source_never_shows() {
    let used = keys_in_source();
    let built = ["channel.", "theme.", "cli.state.", "cli.done."];
    let unused: Vec<_> = catalog("en")
        .into_keys()
        .filter(|key| !used.contains(key) && !built.iter().any(|start| key.starts_with(start)))
        .collect();
    assert!(unused.is_empty(), "never shown: {unused:?}");
}

#[test]
fn every_language_has_every_text_with_its_places() {
    let english = catalog("en");
    let mut problems = Vec::new();
    for code in languages() {
        let translated = catalog(&code);
        let (ours, theirs): (BTreeSet<_>, BTreeSet<_>) =
            (english.keys().collect(), translated.keys().collect());
        if ours != theirs {
            problems.push(format!(
                "{code}: keys differ: {:?}",
                ours.symmetric_difference(&theirs)
            ));
            continue;
        }
        for (key, source) in &english {
            let entry = &translated[key];
            let wanted: BTreeSet<String> =
                forms(source).iter().flat_map(|text| places(text)).collect();
            if source.is_object() && entry.get("other").is_none() {
                problems.push(format!("{code}: {key} has no other form"));
            }
            if source.is_object() != entry.is_object() || forms(entry).is_empty() {
                problems.push(format!("{code}: {key} is not shaped as the source's"));
            }
            for text in forms(entry) {
                // A plural form may leave the count out, where the form itself says it.
                let kept = places(text);
                let lost: Vec<_> = wanted
                    .iter()
                    .filter(|place| !kept.contains(*place) && *place != "count")
                    .collect();
                if text.trim().is_empty() || !lost.is_empty() || !kept.is_subset(&wanted) {
                    problems.push(format!("{code}: {key}: {text:?} does not keep {wanted:?}"));
                }
            }
        }
    }
    assert!(problems.is_empty(), "{problems:#?}");
}
