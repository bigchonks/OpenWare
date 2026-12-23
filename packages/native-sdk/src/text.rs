//! A native tool's text in the person's language (docs/languages.md).
//!
//! A tool keeps one catalog for each of Openware's languages in its `locales` folder, `en.json`
//! being the source, and compiles them in with [`catalogs!`](crate::catalogs). It calls
//! [`install`] once, before it shows anything, and takes every word it shows from [`t`] or
//! [`t_with`]. The language is the one the person chose, which is kept between sessions, or else
//! their system's.

use std::collections::HashMap;
use std::fmt::Display;
use std::sync::{OnceLock, PoisonError, RwLock};

use serde_json::Value;

/// Openware's languages, as every part of the platform reads them.
const LIST: &str = include_str!("../../tool-sdk/src/languages.json");

/// The language every tool is written in, which the specs name controls in.
pub const SOURCE: &str = "en";

/// A language no catalog is written for: the source text with its letters accented and in
/// brackets, such as `[Öþéñ]` for Open. Text that does not change in it was not taken from the
/// catalog, which is how the interface check tells.
pub const PSEUDO: &str = "en-XA";

/// Names a language to start in where the person has chosen none, in place of the system's: a
/// test's machine may be in any language, and the specs name controls in English.
const LANGUAGE_VAR: &str = "OPENWARE_LANGUAGE";
/// The file in the tool's folder that keeps the person's choice.
#[cfg(not(target_arch = "wasm32"))]
const CHOICE: &str = "language";

const PLAIN: &str = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const ACCENTED: &str = "ÅƁÇÐÉƑĜĤÎĴĶĻṀÑÖÞǪŔŠŢÛṼŴẊÝŽåƀçðéƒĝĥîĵķļɱñöþǫŕšţûṽŵẋýž";

/// One of Openware's languages.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Language {
    /// The language's tag, such as `pt-BR`, which also names its catalog file.
    pub code: String,
    /// The language's name in the language itself.
    pub name: String,
    /// Its name in English.
    pub english: String,
    /// The script it is written in, such as `latin` or `han`.
    pub script: String,
    /// Whether it is written from right to left.
    pub rtl: bool,
}

/// Openware's languages, the source first.
pub fn languages() -> &'static [Language] {
    static LANGUAGES: OnceLock<Vec<Language>> = OnceLock::new();
    LANGUAGES.get_or_init(|| {
        let list: Value = serde_json::from_str(LIST).unwrap_or(Value::Null);
        let field = |each: &Value, name: &str| {
            each.get(name)
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_owned()
        };
        list.get("languages")
            .and_then(Value::as_array)
            .map(|all| {
                all.iter()
                    .map(|each| Language {
                        code: field(each, "code"),
                        name: field(each, "name"),
                        english: field(each, "english"),
                        script: field(each, "script"),
                        rtl: field(each, "direction") == "rtl",
                    })
                    .collect()
            })
            .unwrap_or_default()
    })
}

/// Whether `code` is one of Openware's languages, or the pseudo-language.
pub fn is_language(code: &str) -> bool {
    code == PSEUDO || languages().iter().any(|each| each.code == code)
}

/// Openware's language closest to a system's: `pt_PT.UTF-8` gives `pt-BR`, `zh-TW` gives
/// `zh-Hant`, and a language Openware does not have gives none.
pub fn closest(wanted: &str) -> Option<&'static str> {
    let wanted = wanted.split(['.', '@']).next().unwrap_or_default();
    let wanted = wanted.replace('_', "-");
    let mut parts = wanted.split('-');
    let base = parts.next().unwrap_or_default().to_lowercase();
    if base == "zh" {
        let traditional = parts.any(|part| ["Hant", "TW", "HK", "MO"].contains(&part));
        return Some(if traditional { "zh-Hant" } else { "zh-Hans" });
    }
    let codes = || languages().iter().map(|each| each.code.as_str());
    codes()
        .find(|code| code.eq_ignore_ascii_case(&wanted))
        .or_else(|| codes().find(|code| code.split('-').next() == Some(base.as_str())))
}

/// A tool's catalogs: each language's code and the text of its file. [`catalogs!`](crate::catalogs)
/// makes one from the tool's `locales` folder.
#[derive(Clone, Copy, Debug)]
pub struct Catalogs(&'static [(&'static str, &'static str)]);

impl Catalogs {
    pub const fn new(files: &'static [(&'static str, &'static str)]) -> Self {
        Self(files)
    }

    fn file(&self, code: &str) -> Option<&'static str> {
        let found = self.0.iter().find(|(named, _)| *named == code);
        found.map(|(_, text)| *text)
    }
}

/// The catalogs of the crate that calls it, compiled in: one file for each of Openware's
/// languages in its `locales` folder, or in the folder named, from the crate's own. A language
/// with no file stops the build.
#[macro_export]
macro_rules! catalogs {
    () => {
        $crate::catalogs!("locales")
    };
    ($folder:literal) => {
        $crate::__catalogs!(
            $folder, "en", "es", "fr", "de", "it", "pt-BR", "nl", "pl", "tr", "id", "vi", "ru",
            "uk", "ar", "hi", "th", "zh-Hans", "zh-Hant", "ja", "ko"
        )
    };
}

#[doc(hidden)]
#[macro_export]
macro_rules! __catalogs {
    ($folder:literal, $($code:literal),*) => {
        $crate::text::Catalogs::new(&[$((
            $code,
            include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/", $folder, "/", $code, ".json")),
        )),*])
    };
}

/// The words Openware's own controls show, such as a dialog's Cancel.
const OWN: Catalogs = crate::catalogs!();

/// A text, or its plural forms by category.
#[derive(Clone, Debug)]
enum Entry {
    Text(String),
    Forms(HashMap<String, String>),
}

type Table = HashMap<String, Entry>;

fn table(file: Option<&str>) -> Table {
    let parsed = file.and_then(|text| serde_json::from_str::<Value>(text).ok());
    let Some(Value::Object(entries)) = parsed else {
        return Table::new();
    };
    let entry = |value: Value| match value {
        Value::String(text) => Some(Entry::Text(text)),
        Value::Object(forms) => Some(Entry::Forms(
            forms
                .into_iter()
                .filter_map(|(category, form)| Some((category, form.as_str()?.to_owned())))
                .collect(),
        )),
        _ => None,
    };
    entries
        .into_iter()
        .filter_map(|(key, value)| Some((key, entry(value)?)))
        .collect()
}

/// The plural category of `count` in the language `code`, for whole numbers; a fraction is
/// `other` everywhere.
fn category(code: &str, count: f64) -> &'static str {
    if count.fract() != 0.0 || count < 0.0 {
        return "other";
    }
    let n = count as u64;
    let (ones, tens) = (n % 10, n % 100);
    let slavic = || match (ones, tens) {
        (1, t) if t != 11 => "one",
        (2..=4, t) if !(12..=14).contains(&t) => "few",
        _ => "many",
    };
    match code {
        "fr" | "pt-BR" | "hi" if n <= 1 => "one",
        "en" | "es" | "de" | "it" | "nl" | "tr" if n == 1 => "one",
        "pl" if n == 1 => "one",
        "pl" if (2..=4).contains(&ones) && !(12..=14).contains(&tens) => "few",
        "pl" => "many",
        "ru" | "uk" => slavic(),
        "ar" => match (n, tens) {
            (0, _) => "zero",
            (1, _) => "one",
            (2, _) => "two",
            (_, 3..=10) => "few",
            (_, 11..=99) => "many",
            _ => "other",
        },
        _ => "other",
    }
}

/// `text` as the pseudo-language shows it: letters accented, places kept, in brackets.
pub fn pseudo(text: &str) -> String {
    let accented: Vec<char> = ACCENTED.chars().collect();
    let mut shown = String::from("[");
    let mut rest = text;
    while let Some(start) = rest.find('{') {
        let end = rest[start..].find('}').map(|at| start + at + 1);
        let place = end.filter(|&end| is_place(&rest[start..end]));
        let upto = place.unwrap_or(start + 1);
        shown.extend(
            rest[..start]
                .chars()
                .map(|letter| accent(&accented, letter)),
        );
        if place.is_some() {
            shown.push_str(&rest[start..upto]);
        } else {
            shown.push('{');
        }
        rest = &rest[upto..];
    }
    shown.extend(rest.chars().map(|letter| accent(&accented, letter)));
    shown.push(']');
    shown
}

fn accent(accented: &[char], letter: char) -> char {
    let at = PLAIN.chars().position(|plain| plain == letter);
    at.and_then(|at| accented.get(at).copied())
        .unwrap_or(letter)
}

/// Whether `text` is a place such as `{name}`.
fn is_place(text: &str) -> bool {
    let name = text.trim_start_matches('{').trim_end_matches('}');
    text.len() == name.len() + 2
        && !name.is_empty()
        && name
            .chars()
            .all(|letter| letter.is_alphanumeric() || letter == '_')
}

fn fill(template: &str, values: &[(&str, &dyn Display)]) -> String {
    values
        .iter()
        .fold(template.to_owned(), |text, (name, value)| {
            text.replace(&format!("{{{name}}}"), &value.to_string())
        })
}

/// The texts of a tool and of Openware's own controls, in one language.
struct Texts {
    code: String,
    files: [Catalogs; 2],
    source: Table,
    /// The shown language's texts; empty for the source and the pseudo-language.
    shown: Table,
}

impl Texts {
    fn new(tool: Catalogs, code: &str) -> Self {
        let mut texts = Self {
            code: SOURCE.to_owned(),
            files: [OWN, tool],
            source: Table::new(),
            shown: Table::new(),
        };
        texts.source = texts.load(SOURCE);
        texts.show(code);
        texts
    }

    /// The texts of every set of catalogs in one language, the tool's own over Openware's.
    fn load(&self, code: &str) -> Table {
        let tables = self.files.iter().map(|files| table(files.file(code)));
        tables.flatten().collect()
    }

    fn show(&mut self, code: &str) {
        self.shown = if code == SOURCE || code == PSEUDO {
            Table::new()
        } else {
            self.load(code)
        };
        code.clone_into(&mut self.code);
    }

    fn text(&self, key: &str, values: &[(&str, &dyn Display)]) -> String {
        let count = values.iter().find(|(name, _)| *name == "count");
        let count = count.and_then(|(_, value)| value.to_string().parse::<f64>().ok());
        let form = |entry: &Entry, code: &str| match entry {
            Entry::Text(text) => Some(text.clone()),
            Entry::Forms(forms) => count
                .and_then(|count| forms.get(category(code, count)))
                .or_else(|| forms.get("other"))
                .cloned(),
        };
        let own = self
            .shown
            .get(key)
            .and_then(|entry| form(entry, &self.code));
        let source = || self.source.get(key).and_then(|entry| form(entry, SOURCE));
        let template = own.or_else(source).unwrap_or_else(|| key.to_owned());
        if self.code == PSEUDO {
            fill(&pseudo(&template), values)
        } else {
            fill(&template, values)
        }
    }
}

struct Installed {
    /// The tool whose folder keeps the person's choice; none for a program that keeps nothing.
    tool: Option<String>,
    texts: Texts,
}

static INSTALLED: RwLock<Option<Installed>> = RwLock::new(None);

fn with<R>(read: impl FnOnce(&Texts) -> R) -> R {
    let installed = INSTALLED.read().unwrap_or_else(PoisonError::into_inner);
    match installed.as_ref() {
        Some(installed) => read(&installed.texts),
        // A program that installed nothing has Openware's own words, in the source language.
        None => read(&Texts::new(Catalogs::new(&[]), SOURCE)),
    }
}

/// The language the person chose for the tool in an earlier session. In a browser Openware says it.
#[cfg(not(target_arch = "wasm32"))]
fn kept_choice(tool: &str) -> Option<String> {
    let file = crate::agent::live::home(tool).join(CHOICE);
    std::fs::read_to_string(file).ok()
}

#[cfg(not(target_arch = "wasm32"))]
fn keep_choice(tool: &str, code: &str) {
    let folder = crate::agent::live::home(tool);
    // A choice that cannot be kept still holds for this session.
    let _ = std::fs::create_dir_all(&folder);
    let _ = std::fs::write(folder.join(CHOICE), code);
}

#[cfg(target_arch = "wasm32")]
fn kept_choice(_tool: &str) -> Option<String> {
    crate::page::language()
}

#[cfg(target_arch = "wasm32")]
fn keep_choice(_tool: &str, _code: &str) {}

/// The language of the person's system, where it says: the Unix variables, or what Windows or
/// macOS keep for the person.
fn system_language() -> Option<&'static str> {
    let named = ["LC_ALL", "LC_MESSAGES", "LANG"]
        .iter()
        .filter_map(|name| std::env::var(name).ok())
        .find(|value| !value.is_empty() && value != "C" && value != "POSIX");
    named.or_else(asked).as_deref().and_then(closest)
}

/// What the system's own settings program says the person's language is.
#[cfg(windows)]
fn asked() -> Option<String> {
    use std::os::windows::process::CommandExt;
    const NO_WINDOW: u32 = 0x0800_0000;
    let value = |key: &str, name: &str| {
        let output = std::process::Command::new("reg")
            .args(["query", key, "/v", name])
            .creation_flags(NO_WINDOW)
            .output()
            .ok()?;
        let text = String::from_utf8_lossy(&output.stdout).into_owned();
        let line = text
            .lines()
            .find(|line| line.trim_start().starts_with(name))?;
        let found = line.split_whitespace().nth(2)?;
        Some(found.split("\\0").next().unwrap_or(found).to_owned())
    };
    value(r"HKCU\Control Panel\Desktop", "PreferredUILanguages")
        .or_else(|| value(r"HKCU\Control Panel\International", "LocaleName"))
}

#[cfg(target_os = "macos")]
fn asked() -> Option<String> {
    let output = std::process::Command::new("defaults")
        .args(["read", "-g", "AppleLocale"])
        .output()
        .ok()?;
    Some(String::from_utf8_lossy(&output.stdout).trim().to_owned())
}

#[cfg(not(any(windows, target_os = "macos")))]
fn asked() -> Option<String> {
    None
}

/// Gives the program its texts: `catalogs` are the tool's, and `tool` names the folder that keeps
/// the person's choice of language. Call it once, before anything is shown, in the program and in
/// its headless binary alike. The language is then the person's choice, or else their system's,
/// or else the source. `OPENWARE_LANGUAGE` names one to use in place of the system's.
pub fn install(tool: &str, catalogs: Catalogs) {
    let offered = |code: String| Some(code).filter(|code| is_language(code));
    let chosen = kept_choice(tool)
        .map(|text| text.trim().to_owned())
        .and_then(offered);
    let named = || std::env::var(LANGUAGE_VAR).ok().and_then(offered);
    let code = chosen
        .or_else(named)
        .or_else(|| system_language().map(str::to_owned))
        .unwrap_or_else(|| SOURCE.to_owned());
    let installed = Installed {
        tool: Some(tool.to_owned()),
        texts: Texts::new(catalogs, &code),
    };
    *INSTALLED.write().unwrap_or_else(PoisonError::into_inner) = Some(installed);
    crate::ui::language_changed();
}

/// The code of the language the program is shown in.
pub fn language() -> String {
    with(|texts| texts.code.clone())
}

/// The language the program is shown in; the source's entry for the pseudo-language.
pub fn shown() -> Language {
    let code = language();
    let all = languages();
    let found = all.iter().find(|each| each.code == code);
    found.or(all.first()).cloned().unwrap_or(Language {
        code: SOURCE.to_owned(),
        name: String::new(),
        english: String::new(),
        script: "latin".to_owned(),
        rtl: false,
    })
}

/// Shows the program in `code` from the next frame on, and keeps the choice for the next
/// session. A code that is not one of Openware's languages is a problem, and changes nothing.
pub fn set_language(code: &str) -> Result<(), String> {
    if !is_language(code) {
        return Err(format!("{code} is not one of Openware's languages"));
    }
    let tool = {
        let mut installed = INSTALLED.write().unwrap_or_else(PoisonError::into_inner);
        let installed = installed.get_or_insert_with(|| Installed {
            tool: None,
            texts: Texts::new(Catalogs::new(&[]), SOURCE),
        });
        installed.texts.show(code);
        installed.tool.clone()
    };
    if let Some(tool) = tool {
        keep_choice(&tool, code);
    }
    // The window reads the language for its fonts, so nothing here still holds the texts.
    crate::ui::language_changed();
    Ok(())
}

/// The text for a key of the tool's `locales/en.json`, in the language the program is shown in;
/// the source's where that language's catalog has no such key.
pub fn t(key: &str) -> String {
    t_with(key, &[])
}

/// As [`t`], for a text with places: `t_with("file.saved", &[("name", &name)])` fills `{name}`.
/// A text with plural forms picks its form by the value named `count`.
pub fn t_with(key: &str, values: &[(&str, &dyn Display)]) -> String {
    with(|texts| texts.text(key, values))
}

#[cfg(test)]
mod tests {
    use super::*;

    const TOOL: Catalogs = Catalogs::new(&[
        (
            "en",
            r#"{"edit.undo": "Undo", "file.saved": "Saved {name}", "only.english": "Only here",
                "tracks.count": {"one": "{count} track", "other": "{count} tracks"}}"#,
        ),
        (
            "de",
            r#"{"edit.undo": "Rückgängig", "file.saved": "{name} gespeichert"}"#,
        ),
        (
            "pl",
            r#"{"tracks.count": {"one": "{count} ścieżka", "few": "{count} ścieżki",
                "many": "{count} ścieżek"}}"#,
        ),
    ]);

    #[test]
    fn the_languages_are_the_ones_the_catalogs_macro_compiles_in() {
        let codes: Vec<&str> = languages().iter().map(|each| each.code.as_str()).collect();
        let compiled: Vec<&str> = OWN.0.iter().map(|(code, _)| *code).collect();
        assert_eq!(codes, compiled);
        assert_eq!(codes.first(), Some(&SOURCE));
        let list: Value = serde_json::from_str(LIST).unwrap_or(Value::Null);
        assert_eq!(list["source"], SOURCE);
        assert_eq!(list["pseudo"], PSEUDO);
        assert!(is_language("pt-BR") && is_language(PSEUDO) && !is_language("tlh"));
        assert!(languages().iter().any(|each| each.code == "ar" && each.rtl));
    }

    #[test]
    fn the_openwares_own_words_are_in_every_language() {
        for language in languages() {
            let words = table(OWN.file(&language.code));
            assert!(
                matches!(words.get("openware.cancel"), Some(Entry::Text(text)) if !text.is_empty()),
                "{} has no openware.cancel",
                language.code
            );
        }
    }

    #[test]
    fn a_text_is_the_sources_until_another_language_is_shown() {
        let texts = Texts::new(TOOL, SOURCE);
        assert_eq!(texts.text("edit.undo", &[]), "Undo");
        assert_eq!(
            texts.text("file.saved", &[("name", &"a.wav")]),
            "Saved a.wav"
        );
        assert_eq!(texts.text("tracks.count", &[("count", &1)]), "1 track");
        assert_eq!(texts.text("tracks.count", &[("count", &4)]), "4 tracks");
        assert_eq!(texts.text("openware.cancel", &[]), "Cancel");
        assert_eq!(texts.text("no.such.key", &[]), "no.such.key");
    }

    #[test]
    fn a_text_follows_the_shown_language_and_falls_back_key_by_key() {
        let mut texts = Texts::new(TOOL, "de");
        assert_eq!(texts.text("edit.undo", &[]), "Rückgängig");
        assert_eq!(
            texts.text("file.saved", &[("name", &"a.wav")]),
            "a.wav gespeichert"
        );
        assert_eq!(texts.text("only.english", &[]), "Only here");
        assert_eq!(texts.text("openware.cancel", &[]), "Abbrechen");
        texts.show("pl");
        let counted: Vec<String> = [1, 3, 5, 22]
            .iter()
            .map(|count| texts.text("tracks.count", &[("count", count)]))
            .collect();
        assert_eq!(
            counted,
            ["1 ścieżka", "3 ścieżki", "5 ścieżek", "22 ścieżki"]
        );
    }

    #[test]
    fn the_pseudo_language_accents_the_source_and_keeps_places() {
        assert_eq!(pseudo("Open"), "[Öþéñ]");
        assert_eq!(pseudo("Saved {name} {"), "[Šåṽéð {name} {]");
        let texts = Texts::new(TOOL, PSEUDO);
        assert_eq!(texts.text("edit.undo", &[]), "[Ûñðö]");
        assert_eq!(
            texts.text("file.saved", &[("name", &"a.wav")]),
            "[Šåṽéð a.wav]"
        );
        assert_eq!(texts.text("tracks.count", &[("count", &1)]), "[1 ţŕåçķ]");
    }

    #[test]
    fn plural_categories_follow_each_languages_rules() {
        let of = |code, counts: [u32; 6]| counts.map(|count| category(code, f64::from(count)));
        let counts = [0, 1, 2, 5, 11, 21];
        assert_eq!(
            of("en", counts),
            ["other", "one", "other", "other", "other", "other"]
        );
        assert_eq!(
            of("fr", counts),
            ["one", "one", "other", "other", "other", "other"]
        );
        assert_eq!(
            of("ru", counts),
            ["many", "one", "few", "many", "many", "one"]
        );
        assert_eq!(
            of("pl", counts),
            ["many", "one", "few", "many", "many", "many"]
        );
        assert_eq!(
            of("ar", counts),
            ["zero", "one", "two", "few", "many", "many"]
        );
        assert_eq!(of("ja", counts), ["other"; 6]);
        assert_eq!(category("en", 1.5), "other");
    }

    #[test]
    fn a_systems_language_gives_the_openwares_closest() {
        assert_eq!(closest("de_AT.UTF-8"), Some("de"));
        assert_eq!(closest("pt_PT"), Some("pt-BR"));
        assert_eq!(closest("pt-br"), Some("pt-BR"));
        assert_eq!(closest("zh_TW.UTF-8"), Some("zh-Hant"));
        assert_eq!(closest("zh-CN"), Some("zh-Hans"));
        assert_eq!(closest("tlh"), None);
    }
}
