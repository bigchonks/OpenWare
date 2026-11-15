//! What the platform gives every native tool: its version and in-app updates.

mod settings;
pub mod updates;

/// The version this build was packaged as, such as `0.1.47`, or `0.0.0-dev` for a build that was
/// not packaged.
pub fn version() -> &'static str {
    &settings::current().version
}
