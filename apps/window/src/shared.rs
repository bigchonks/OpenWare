//! The sign-in of the Openware app, which its installed apps use too: a person signs in once. The
//! Openware app keeps its session in a file only the person reads (`apps/desktop`), and an app
//! whose channel has the same website sends that session with its account requests.

use std::path::{Path, PathBuf};

use serde_json::Value;
use wry::http::HeaderMap;

use crate::forward::Session;

const OPENWARE: &str = "openware";
const FILE: &str = "account.json";

/// Where the Openware app keeps its session.
pub fn file() -> PathBuf {
    openware_native::agent::live::home(OPENWARE).join(FILE)
}

/// The session of the Openware app, as a request carries it.
#[derive(Debug, PartialEq, Eq)]
pub struct Shared(String);

impl Shared {
    /// The session `file` keeps for `site`. None when nobody is signed in there.
    pub fn read(file: &Path, site: &str) -> Option<Self> {
        let kept: Value = serde_json::from_str(&std::fs::read_to_string(file).ok()?).ok()?;
        let text = |name: &str| kept.get(name).and_then(Value::as_str);
        let token = text("token").filter(|token| !token.is_empty())?;
        (text("site") == Some(site)).then(|| Self(format!("Bearer {token}")))
    }
}

impl Session for Shared {
    fn header(&self) -> Option<(&'static str, String)> {
        Some(("Authorization", self.0.clone()))
    }

    fn answered(&self, _: &HeaderMap) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_openware_app_s_session_is_used_for_its_own_website_alone() {
        let file = std::env::temp_dir().join(format!("openware-shared-{}", std::process::id()));
        let site = "https://openware.example";
        assert_eq!(Shared::read(&file, site), None);
        std::fs::write(
            &file,
            r#"{"site": "https://openware.example", "token": "t0"}"#,
        )
        .unwrap();
        let shared = Shared::read(&file, site).unwrap();
        assert_eq!(
            shared.header(),
            Some(("Authorization", "Bearer t0".to_owned()))
        );
        assert_eq!(Shared::read(&file, "https://staging.example"), None);
        std::fs::write(
            &file,
            r#"{"site": "https://openware.example", "token": ""}"#,
        )
        .unwrap();
        assert_eq!(Shared::read(&file, site), None);
        std::fs::remove_file(&file).unwrap();
    }
}
