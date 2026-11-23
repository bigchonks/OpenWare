//! The update feed the platform serves at `<site>/releases/apps/<tool>.json`.

use std::cmp::Ordering;

use serde_json::Value;

use super::verify::is_hex;
use super::{Change, UpdateError};

#[derive(Clone, Debug)]
pub(crate) struct Feed {
    pub version: Option<String>,
    pub page: String,
    pub changes: Vec<Change>,
    pub downloads: Vec<Download>,
}

#[derive(Clone, Debug)]
pub(crate) struct Download {
    pub os: String,
    pub arch: String,
    pub url: String,
    pub size: u64,
    pub sha256: String,
    pub signature: Option<String>,
}

pub(crate) fn bad(detail: &str) -> UpdateError {
    UpdateError::Feed(detail.to_owned())
}

pub(crate) fn text(value: &Value, field: &str) -> Option<String> {
    value.get(field).and_then(Value::as_str).map(str::to_owned)
}

pub(crate) fn list(value: &Value, field: &str) -> Vec<Value> {
    value
        .get(field)
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
}

fn texts(value: &Value, field: &str) -> Vec<String> {
    list(value, field)
        .iter()
        .filter_map(|item| item.as_str().map(str::to_owned))
        .collect()
}

fn change(value: &Value) -> Option<Change> {
    Some(Change {
        version: text(value, "version").filter(|version| numbers(version).is_some())?,
        date: text(value, "date").unwrap_or_default(),
        added: texts(value, "added"),
        fixed: texts(value, "fixed"),
    })
}

fn download(value: &Value) -> Result<Download, UpdateError> {
    let field = |name: &str| text(value, name).ok_or_else(|| bad("a download is incomplete"));
    let found = Download {
        os: field("os")?,
        arch: field("arch")?,
        url: field("url")?,
        size: value
            .get("size")
            .and_then(Value::as_u64)
            .ok_or_else(|| bad("a download has no size"))?,
        sha256: field("sha256")?,
        signature: text(value, "signature"),
    };
    if !is_hex(&found.sha256, 64) {
        return Err(bad("a download's SHA-256 is not valid"));
    }
    Ok(found)
}

pub(crate) fn parse(tool: &str, body: &str) -> Result<Feed, UpdateError> {
    let value: Value = serde_json::from_str(body).map_err(|_| bad("it is not JSON"))?;
    if text(&value, "id").is_some_and(|id| id != tool) {
        return Err(bad("it describes another app"));
    }
    from_value(&value)
}

/// One app's feed, as its own address gives it and as the catalog lists it.
pub(crate) fn from_value(value: &Value) -> Result<Feed, UpdateError> {
    if !value.is_object() {
        return Err(bad("it is not a JSON object"));
    }
    let version = text(value, "version");
    if version.as_deref().is_some_and(|v| numbers(v).is_none()) {
        return Err(bad("its version is not a version number"));
    }
    Ok(Feed {
        version,
        page: text(value, "page").unwrap_or_default(),
        changes: list(value, "changes").iter().filter_map(change).collect(),
        downloads: list(value, "downloads")
            .iter()
            .map(download)
            .collect::<Result<_, _>>()?,
    })
}

/// The dotted numbers a version starts with: `0.1.47-dev` gives 0, 1 and 47.
fn numbers(version: &str) -> Option<Vec<u64>> {
    let end = version
        .find(|c: char| !c.is_ascii_digit() && c != '.')
        .unwrap_or(version.len());
    let parts: Option<Vec<u64>> = version
        .get(..end)?
        .trim_end_matches('.')
        .split('.')
        .map(|part| part.parse().ok())
        .collect();
    parts.filter(|found| !found.is_empty())
}

/// Orders two versions by their numbers, a missing part counting as 0. A suffix such as `-dev` is
/// ignored, and a version without numbers sorts first.
pub(crate) fn compare(left: &str, right: &str) -> Ordering {
    let (left, right) = (
        numbers(left).unwrap_or_default(),
        numbers(right).unwrap_or_default(),
    );
    let part = |parts: &[u64], index: usize| parts.get(index).copied().unwrap_or(0);
    (0..left.len().max(right.len()))
        .map(|index| part(&left, index).cmp(&part(&right, index)))
        .find(|order| order.is_ne())
        .unwrap_or(Ordering::Equal)
}
