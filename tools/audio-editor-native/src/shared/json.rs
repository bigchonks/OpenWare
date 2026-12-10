//! A JSON value and its writer: the headless protocol's lines, the commands' arguments and
//! results, and the theme tokens.

use super::json_reader;
use std::fmt::{self, Display, Formatter, Write};

#[derive(Clone, Debug, PartialEq)]
pub enum Json {
    Null,
    Bool(bool),
    Number(f64),
    String(String),
    Array(Vec<Json>),
    /// Members in the order they were read or written.
    Object(Vec<(String, Json)>),
}

impl Json {
    /// Reads one JSON value that fills `text`, apart from white space.
    pub fn parse(text: &str) -> Result<Json, String> {
        json_reader::parse(text)
    }

    /// An object with these members, in this order.
    pub fn object<'a>(members: impl IntoIterator<Item = (&'a str, Json)>) -> Json {
        let members = members.into_iter();
        Json::Object(
            members
                .map(|(key, value)| (key.to_string(), value))
                .collect(),
        )
    }

    /// The member named `key`, or None when this is not an object or has no such member.
    pub fn get(&self, key: &str) -> Option<&Json> {
        let Json::Object(members) = self else {
            return None;
        };
        members
            .iter()
            .find(|(name, _)| name == key)
            .map(|(_, value)| value)
    }

    pub fn as_f64(&self) -> Option<f64> {
        let Json::Number(number) = self else {
            return None;
        };
        Some(*number)
    }

    /// A whole number from 0 up, such as a track's index.
    pub fn as_index(&self) -> Option<usize> {
        let number = self.as_f64().filter(|n| *n >= 0.0 && n.fract() == 0.0)?;
        Some(number as usize)
    }

    pub fn as_str(&self) -> Option<&str> {
        let Json::String(text) = self else {
            return None;
        };
        Some(text)
    }

    /// This over `under`: objects update `under`'s members; else replaces it.
    pub fn over(&self, under: Option<&Json>) -> Json {
        let (Json::Object(_), Some(Json::Object(kept))) = (self, under) else {
            return self.clone();
        };
        let member =
            |(name, kept): &(String, Json)| (name.clone(), self.get(name).unwrap_or(kept).clone());
        Json::Object(kept.iter().map(member).collect())
    }

    /// An object's number members, clamped to `low`..=`high`.
    pub fn clamped(&self, (low, high): (f64, f64)) -> Json {
        let Json::Object(members) = self else {
            return Json::Null;
        };
        let number = |value: &Json| Some(Json::Number(value.as_f64()?.clamp(low, high)));
        Json::object(
            members
                .iter()
                .filter_map(|(name, value)| Some((name.as_str(), number(value)?))),
        )
    }

    /// The items of an array; none for anything else.
    pub fn as_array(&self) -> &[Json] {
        let Json::Array(items) = self else { return &[] };
        items
    }
}

/// Sets the setting `arg` of the object `settings` to `value`, as an effect's settings hold it.
pub fn set(settings: &mut Json, arg: &str, value: Json) {
    if let Json::Object(members) = settings {
        members.retain(|(name, _)| name != arg);
        members.push((arg.to_string(), value));
    }
}

/// The number the setting `arg` holds, or 0.
pub fn number(settings: &Json, arg: &str) -> f64 {
    settings.get(arg).and_then(Json::as_f64).unwrap_or_default()
}

/// Whether the checkbox setting `arg` is checked.
pub fn checked(settings: &Json, arg: &str) -> bool {
    settings.get(arg) == Some(&Json::Bool(true))
}

/// A toggle's bool `on` argument, else `!now`.
pub fn switched(args: &Json, now: bool) -> bool {
    match args.get("on") {
        Some(Json::Bool(on)) => *on,
        _ => !now,
    }
}

impl From<&str> for Json {
    fn from(text: &str) -> Self {
        Json::String(text.to_string())
    }
}

impl<T: Into<Json>> FromIterator<T> for Json {
    fn from_iter<I: IntoIterator<Item = T>>(items: I) -> Self {
        Json::Array(items.into_iter().map(Into::into).collect())
    }
}

impl Display for Json {
    fn fmt(&self, out: &mut Formatter) -> fmt::Result {
        match self {
            Json::Null => out.write_str("null"),
            Json::Bool(value) => write!(out, "{value}"),
            Json::Number(number) if number.is_finite() => write!(out, "{number}"),
            Json::Number(_) => out.write_str("null"),
            Json::String(text) => write_string(out, text),
            Json::Array(items) => write_list(out, "[]", items, |out, item| write!(out, "{item}")),
            Json::Object(members) => write_list(out, "{}", members, |out, (key, value)| {
                write_string(out, key)?;
                write!(out, ":{value}")
            }),
        }
    }
}

/// Items between the two characters of `brackets`, separated by commas.
fn write_list<T>(
    out: &mut Formatter,
    brackets: &str,
    items: &[T],
    write_item: impl Fn(&mut Formatter, &T) -> fmt::Result,
) -> fmt::Result {
    out.write_str(&brackets[..1])?;
    for (index, item) in items.iter().enumerate() {
        out.write_str(if index > 0 { "," } else { "" })?;
        write_item(out, item)?;
    }
    out.write_str(&brackets[1..])
}

fn write_string(out: &mut Formatter, text: &str) -> fmt::Result {
    out.write_char('"')?;
    for character in text.chars() {
        match character {
            '"' | '\\' => write!(out, "\\{character}")?,
            control if control < ' ' => write!(out, "\\u{:04x}", u32::from(control))?,
            other => out.write_char(other)?,
        }
    }
    out.write_char('"')
}
