//! Where a build looks for updates and whose signature it trusts, fixed when it is compiled.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use serde_json::Value;

const UNPACKAGED: &str = "0.0.0-dev";
const TEST_FILE: &str = "OPENWARE_UPDATE_TEST";

#[derive(Clone, Debug, Default)]
pub(crate) struct Settings {
    pub version: String,
    pub stable: Option<String>,
    pub preview: Option<String>,
    pub public_key: Option<String>,
    /// Test settings only: where `install` writes the update, in place of the running binary.
    pub target: Option<PathBuf>,
}

pub(crate) fn current() -> &'static Settings {
    static CURRENT: OnceLock<Settings> = OnceLock::new();
    CURRENT.get_or_init(|| {
        let mut settings = compiled();
        if cfg!(debug_assertions)
            && let Some(path) = std::env::var_os(TEST_FILE)
        {
            apply_test_file(&mut settings, Path::new(&path));
        }
        settings
    })
}

fn set(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_owned)
}

fn compiled() -> Settings {
    Settings {
        version: set(option_env!("OPENWARE_APP_VERSION")).unwrap_or_else(|| UNPACKAGED.to_owned()),
        stable: set(option_env!("OPENWARE_UPDATE_STABLE")),
        preview: set(option_env!("OPENWARE_UPDATE_PREVIEW")),
        public_key: set(option_env!("OPENWARE_UPDATE_PUBLIC_KEY")),
        target: None,
    }
}

/// Debug builds take the harness's settings from the JSON file `OPENWARE_UPDATE_TEST` names.
fn apply_test_file(settings: &mut Settings, path: &Path) {
    let Ok(text) = std::fs::read_to_string(path) else {
        return;
    };
    let Ok(file) = serde_json::from_str::<Value>(&text) else {
        return;
    };
    let field = |name: &str| set(file.get(name).and_then(Value::as_str));
    if let Some(version) = field("version") {
        settings.version = version;
    }
    for (name, site) in [
        ("stable", &mut settings.stable),
        ("preview", &mut settings.preview),
        ("public_key", &mut settings.public_key),
    ] {
        if file.get(name).is_some() {
            *site = field(name);
        }
    }
    settings.target = field("target").map(PathBuf::from);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_unpackaged_build_has_the_development_version_and_no_sites() {
        let settings = compiled();
        assert_eq!(settings.version, "0.0.0-dev");
        assert_eq!(crate::version(), "0.0.0-dev");
        assert!(settings.stable.is_none() && settings.public_key.is_none());
    }

    #[test]
    fn the_test_file_replaces_what_it_names() {
        let path =
            std::env::temp_dir().join(format!("openware-native-{}.json", std::process::id()));
        let mut settings = Settings {
            version: "0.1.5".to_owned(),
            stable: Some("https://openware.example".to_owned()),
            preview: Some("https://staging.openware.example".to_owned()),
            ..Settings::default()
        };
        std::fs::write(
            &path,
            r#"{"version": "0.1.6", "stable": "http://127.0.0.1:9", "preview": "", "target": "/tmp/app"}"#,
        )
        .unwrap();
        apply_test_file(&mut settings, &path);
        std::fs::remove_file(&path).unwrap();
        assert_eq!(settings.version, "0.1.6");
        assert_eq!(settings.stable.as_deref(), Some("http://127.0.0.1:9"));
        assert_eq!(settings.preview, None);
        assert_eq!(settings.public_key, None);
        assert_eq!(settings.target, Some(PathBuf::from("/tmp/app")));

        let before = settings.clone();
        apply_test_file(&mut settings, &path);
        assert_eq!(settings.version, before.version);
    }
}
