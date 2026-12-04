//! Requests to the platform: the feed and the download.

use std::io::Read;
use std::time::Duration;

use ureq::Agent;

use super::UpdateError;

const CONNECT: Duration = Duration::from_secs(10);
const CHECK: Duration = Duration::from_secs(20);
const READ: Duration = Duration::from_secs(30);
const MAX_FEED_BYTES: u64 = 1024 * 1024;
const MAX_CATALOG_BYTES: u64 = 16 * 1024 * 1024;
const NO_FEED: &str = "the site has none for this app";
const NO_CATALOG: &str = "the site lists no apps";

fn is_loopback(host: &str) -> bool {
    let host = host.to_ascii_lowercase();
    host == "localhost" || host.ends_with(".localhost") || host == "127.0.0.1" || host == "[::1]"
}

/// The host of an `http` address, without its port.
fn host(rest: &str) -> Option<&str> {
    let end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let authority = rest.get(..end)?;
    if authority.is_empty() || authority.contains('@') {
        return None;
    }
    if authority.starts_with('[') {
        return authority.get(..=authority.find(']')?);
    }
    authority.split(':').next()
}

/// Updates travel over HTTPS. Plain HTTP is for this computer only, as test servers use.
pub(crate) fn allowed(url: &str) -> bool {
    if let Some(rest) = url.strip_prefix("https://") {
        return host(rest).is_some();
    }
    url.strip_prefix("http://")
        .and_then(host)
        .is_some_and(is_loopback)
}

fn secure(url: &str) -> bool {
    url.starts_with("https://")
}

/// Whether a site on this computer, read over plain HTTP, gave the feed. Only such a feed may
/// name plain-HTTP addresses.
pub(crate) fn is_local(site: &str) -> bool {
    !secure(site)
}

/// What a feed may name as a download or a page: `local_site` says where the feed came from.
pub(crate) fn allowed_from(local_site: bool, url: &str) -> bool {
    allowed(url) && (local_site || secure(url))
}

pub(crate) fn refused(url: &str) -> UpdateError {
    UpdateError::Network(format!("{url} is not an HTTPS address"))
}

fn agent(url: &str, tool: &str, check: bool) -> Result<Agent, UpdateError> {
    if !allowed(url) {
        return Err(refused(url));
    }
    let config = Agent::config_builder()
        .https_only(secure(url))
        .timeout_connect(Some(CONNECT))
        .timeout_global(check.then_some(CHECK))
        .timeout_per_read(Some(READ))
        .user_agent(format!("openware-native/{} ({tool})", crate::version()))
        .build();
    Ok(config.into())
}

/// `missing` says what a 404 answer means for this request.
fn failed(error: &ureq::Error, missing: &str) -> UpdateError {
    let detail = match error {
        ureq::Error::StatusCode(404) => return UpdateError::Feed(missing.to_owned()),
        ureq::Error::StatusCode(code) => format!("it answered with status {code}"),
        ureq::Error::Timeout(_) => "it took too long to answer".to_owned(),
        ureq::Error::HostNotFound => "its address was not found".to_owned(),
        other => other.to_string(),
    };
    UpdateError::Network(detail)
}

/// The JSON document at `url`, of at most `limit` bytes.
fn document(url: &str, tool: &str, limit: u64, missing: &str) -> Result<String, UpdateError> {
    let mut response = agent(url, tool, true)?
        .get(url)
        .header("Accept", "application/json")
        .call()
        .map_err(|error| failed(&error, missing))?;
    response
        .body_mut()
        .with_config()
        .limit(limit)
        .read_to_string()
        .map_err(|error| failed(&error, missing))
}

pub(crate) fn feed(site: &str, tool: &str) -> Result<String, UpdateError> {
    let url = format!("{}/releases/apps/{tool}.json", site.trim_end_matches('/'));
    document(&url, tool, MAX_FEED_BYTES, NO_FEED)
}

/// Every app of the site's release, for the program `tool` that asks.
pub(crate) fn catalog(site: &str, tool: &str) -> Result<String, UpdateError> {
    let url = format!("{}/releases/apps.json", site.trim_end_matches('/'));
    document(&url, tool, MAX_CATALOG_BYTES, NO_CATALOG)
}

/// Reads the download in chunks, giving each to `chunk`.
pub(crate) fn download(
    url: &str,
    tool: &str,
    chunk: &mut dyn FnMut(&[u8]) -> Result<(), UpdateError>,
) -> Result<(), UpdateError> {
    let response = agent(url, tool, false)?
        .get(url)
        .call()
        .map_err(|error| failed(&error, "the site no longer has the download"))?;
    let mut reader = response.into_body().into_reader();
    let mut buffer = vec![0u8; 64 * 1024];
    loop {
        let read = reader
            .read(&mut buffer)
            .map_err(|error| UpdateError::Network(error.to_string()))?;
        if read == 0 {
            return Ok(());
        }
        chunk(buffer.get(..read).unwrap_or_default())?;
    }
}
