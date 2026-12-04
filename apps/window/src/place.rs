//! The window's size from the last time, so the app opens as the person left it.

use std::path::Path;

use serde_json::{Value, json};

const FILE: &str = "window-state.json";
const SMALLEST: (u32, u32) = (480, 360);
const LARGEST: u32 = 16_384;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Placement {
    pub width: u32,
    pub height: u32,
    pub maximized: bool,
}

impl Default for Placement {
    fn default() -> Self {
        Self {
            width: 1280,
            height: 800,
            maximized: false,
        }
    }
}

/// The smallest size the window takes.
pub const fn smallest() -> (u32, u32) {
    SMALLEST
}

pub fn load(folder: &Path) -> Placement {
    let read = || {
        let text = std::fs::read_to_string(folder.join(FILE)).ok()?;
        let kept: Value = serde_json::from_str(&text).ok()?;
        let side = |name: &str| {
            kept.get(name)?
                .as_u64()
                .and_then(|side| u32::try_from(side).ok())
        };
        Some(Placement {
            width: side("width")?.clamp(SMALLEST.0, LARGEST),
            height: side("height")?.clamp(SMALLEST.1, LARGEST),
            maximized: kept
                .get("maximized")
                .and_then(Value::as_bool)
                .unwrap_or(false),
        })
    };
    read().unwrap_or_default()
}

/// Keeps the placement. One that cannot be kept only means the default next time.
pub fn save(folder: &Path, placement: Placement) {
    let kept = json!({"width": placement.width, "height": placement.height, "maximized": placement.maximized});
    let _ = std::fs::create_dir_all(folder);
    let _ = std::fs::write(folder.join(FILE), kept.to_string());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_placement_is_kept_and_a_wrong_one_is_the_default() {
        let folder =
            std::env::temp_dir().join(format!("openware-window-place-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        assert_eq!(load(&folder), Placement::default());
        let kept = Placement {
            width: 900,
            height: 700,
            maximized: true,
        };
        save(&folder, kept);
        assert_eq!(load(&folder), kept);
        std::fs::write(folder.join(FILE), r#"{"width": 1, "height": 99999999}"#).unwrap();
        assert_eq!(
            load(&folder),
            Placement {
                width: 480,
                height: 16_384,
                maximized: false
            }
        );
        std::fs::write(folder.join(FILE), "not json").unwrap();
        assert_eq!(load(&folder), Placement::default());
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
