//! The platform's last answer for each channel, kept between sessions. The window lists the apps
//! from it the moment it opens, and asks the platform beside.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use openware_native::updates::Channel;
use serde_json::{Value, json};

use super::library::write_whole;

/// A catalog as a site sent it, and when.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Kept {
    pub body: String,
    pub checked: SystemTime,
}

fn file(state: &Path, channel: Channel) -> PathBuf {
    state.join(format!("catalog-{}.json", channel.as_str()))
}

/// Keeps what `site` answered for the channel. An answer that cannot be kept is asked for again
/// by the next session.
pub fn keep(state: &Path, channel: Channel, site: &str, kept: &Kept) {
    let since = kept.checked.duration_since(UNIX_EPOCH).unwrap_or_default();
    let written = json!({"site": site, "checked": since.as_secs(), "body": kept.body});
    let _ = write_whole(&file(state, channel), &written.to_string());
}

/// What `site` last answered for the channel. None when nothing is kept, or when it is another
/// site's answer, as after a build for another platform ran here.
pub fn load(state: &Path, channel: Channel, site: &str) -> Option<Kept> {
    let text = std::fs::read_to_string(file(state, channel)).ok()?;
    let kept: Value = serde_json::from_str(&text).ok()?;
    if kept.get("site").and_then(Value::as_str) != Some(site) {
        return None;
    }
    let checked = kept.get("checked").and_then(Value::as_u64)?;
    Some(Kept {
        body: kept.get("body").and_then(Value::as_str)?.to_owned(),
        checked: UNIX_EPOCH + Duration::from_secs(checked),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const SITE: &str = "https://openware.example";

    #[test]
    fn an_answer_is_kept_for_its_channel_and_its_site_alone() {
        let state = std::env::temp_dir().join(format!("openware-catalog-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&state);
        assert_eq!(load(&state, Channel::Stable, SITE), None);

        let kept = Kept {
            body: r#"{"apps": []}"#.to_owned(),
            checked: UNIX_EPOCH + Duration::from_secs(1_800_000_000),
        };
        keep(&state, Channel::Stable, SITE, &kept);
        assert_eq!(load(&state, Channel::Stable, SITE), Some(kept));
        assert_eq!(load(&state, Channel::Preview, SITE), None);
        assert_eq!(load(&state, Channel::Stable, "https://other.example"), None);

        std::fs::write(file(&state, Channel::Stable), "half a fi").unwrap();
        assert_eq!(load(&state, Channel::Stable, SITE), None);
        std::fs::remove_dir_all(&state).unwrap();
    }
}
