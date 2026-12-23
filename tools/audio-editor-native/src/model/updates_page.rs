//! Software Update in a browser, where there is none: a page is always the newest version.

use crate::shared::json::Json;

/// The state of Software Update, which has nothing to say but the version.
#[derive(Clone, Debug, Default)]
pub struct Updates;

impl Updates {
    pub fn kept() -> Updates {
        Updates
    }

    pub fn can_install(&self) -> bool {
        false
    }

    /// Software Update as the session's state gives it.
    pub fn state(&self) -> Json {
        Json::object([("installed", openware_native::version().into())])
    }
}
