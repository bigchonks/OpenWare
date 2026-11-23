//! The person's choices, kept between sessions.

use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use suite_native::updates::Channel;

use super::library::write_whole;

const FILE: &str = "preferences.json";
pub const THEMES: [&str; 3] = ["system", "light", "dark"];

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Preferences {
    file: PathBuf,
    /// Which releases the apps come from: Stable is production, Preview is staging.
    pub channel: Channel,
    /// Whether an installed app gets an entry in the system's application menu.
    pub shortcuts: bool,
    /// One of [`THEMES`].
    pub theme: String,
}

impl Preferences {
    /// The choices kept in `state`, or the defaults where none are kept or the file cannot be read.
    pub fn load(state: &Path) -> Self {
        let file = state.join(FILE);
        let kept: Value = std::fs::read_to_string(&file)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        let text = |name: &str| kept.get(name).and_then(Value::as_str);
        Self {
            file,
            channel: text("channel")
                .and_then(|c| c.parse().ok())
                .unwrap_or_default(),
            shortcuts: kept
                .get("shortcuts")
                .and_then(Value::as_bool)
                .unwrap_or(true),
            theme: text("theme")
                .filter(|theme| THEMES.contains(theme))
                .unwrap_or(THEMES[0])
                .to_owned(),
        }
    }

    /// Keeps the choices. One that cannot be kept still holds for this session.
    pub fn save(&self) {
        let kept = json!({
            "channel": self.channel.as_str(),
            "shortcuts": self.shortcuts,
            "theme": self.theme,
        });
        let _ = write_whole(&self.file, &kept.to_string());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn choices_are_kept_and_what_cannot_be_read_gives_the_defaults() {
        let state = std::env::temp_dir().join(format!("suite-preferences-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&state);
        let mut preferences = Preferences::load(&state);
        assert_eq!(preferences.channel, Channel::Stable);
        assert!(preferences.shortcuts);
        assert_eq!(preferences.theme, "system");

        preferences.channel = Channel::Preview;
        preferences.shortcuts = false;
        preferences.theme = "dark".to_owned();
        preferences.save();
        assert_eq!(Preferences::load(&state), preferences);

        std::fs::write(
            state.join(FILE),
            r#"{"channel": "beta", "theme": "pink", "shortcuts": 3}"#,
        )
        .unwrap();
        let read = Preferences::load(&state);
        assert_eq!(
            (read.channel, read.shortcuts, read.theme.as_str()),
            (Channel::Stable, true, "system")
        );
        std::fs::remove_dir_all(&state).unwrap();
    }
}
