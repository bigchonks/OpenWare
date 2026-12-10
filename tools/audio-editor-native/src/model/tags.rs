//! Project metadata tags exports write (audio.metadata), and Set Default's tags.

use crate::model::settings;
use crate::shared::json::Json;

/// Per standard tag: arg, dialog name, WAV INFO, Vorbis comment and ID3v2 ids.
pub const STANDARD: [[&str; 5]; 7] = [
    ["artistName", "Artist Name", "IART", "ARTIST", "TPE1"],
    ["trackTitle", "Track Title", "INAM", "TITLE", "TIT2"],
    ["albumTitle", "Album Title", "IPRD", "ALBUM", "TALB"],
    ["trackNumber", "Track Number", "ITRK", "TRACKNUMBER", "TRCK"],
    ["year", "Year", "ICRD", "DATE", "TDRC"],
    ["genre", "Genre", "IGNR", "GENRE", "TCON"],
    ["comments", "Comments", "ICMT", "COMMENT", "COMM"],
];

const DEFAULTS: &str = "metadataDefaults";

/// Names and values: standard tags in STANDARD order, then custom ones.
#[derive(Clone, Debug, PartialEq)]
pub struct Tags(pub Vec<(String, String)>);

impl Default for Tags {
    /// Set Default's kept tags, else empty ones.
    fn default() -> Self {
        let kept = settings::load(DEFAULTS).and_then(|text| Json::parse(&text).ok());
        let empty = STANDARD.map(|tag| (tag[1].to_string(), String::new()));
        let mut tags = Tags(empty.into());
        tags.set(kept.as_ref().unwrap_or(&Json::Null));
        tags
    }
}

impl Tags {
    /// Sets tags like edit.metadata: standard ones by arg, all custom ones by custom {tag: value}.
    pub fn set(&mut self, args: &Json) {
        let text = |value: &Json| match value {
            Json::String(text) => text.clone(),
            other => other.to_string(),
        };
        for (tag, (_, value)) in STANDARD.iter().zip(&mut self.0) {
            if let Some(given) = args.get(tag[0]).filter(|given| **given != Json::Null) {
                *value = text(given);
            }
        }
        if let Some(Json::Object(custom)) = args.get("custom") {
            self.0.truncate(STANDARD.len());
            let named = custom.iter().filter(|(tag, _)| !tag.trim().is_empty());
            let named = named.map(|(tag, value)| (tag.trim().to_string(), text(value)));
            self.0.extend(named);
        }
    }

    /// As edit.metadata's args.
    pub fn to_json(&self) -> Json {
        let value = |(_, value): &(String, String)| Json::from(value.as_str());
        let standard = STANDARD.iter().zip(&self.0);
        let standard = standard.map(|(tag, row)| (tag[0], value(row)));
        let custom = self.0[STANDARD.len()..].iter();
        let custom = custom.map(|row| (row.0.clone(), value(row))).collect();
        Json::object(standard.chain([("custom", Json::Object(custom))]))
    }

    pub fn keep_as_default(&self) {
        settings::save(DEFAULTS, &self.to_json().to_string());
    }

    /// Tags with values: STANDARD ids (None if custom), name and value.
    pub fn filled(&self) -> impl Iterator<Item = (Option<&[&str; 5]>, &str, &str)> {
        let ids = STANDARD.iter().map(Some).chain(std::iter::repeat(None));
        let tags = ids.zip(&self.0).filter(|(_, (_, value))| !value.is_empty());
        tags.map(|(ids, (name, value))| (ids, name.as_str(), value.as_str()))
    }
}
