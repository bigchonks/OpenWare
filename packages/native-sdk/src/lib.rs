//! What the platform gives every native tool: its version, in-app updates, the suite's icons,
//! the suite's controls, its text in the person's language, and its command line and MCP server.

pub mod agent;
pub mod icons;
mod settings;
pub mod text;
pub mod ui;
pub mod updates;

/// The version this build was packaged as, such as `0.1.47`, or `0.0.0-dev` for a build that was
/// not packaged.
pub fn version() -> &'static str {
    &settings::current().version
}
