//! What the platform gives every native tool: its version, in-app updates, Openware's icons,
//! Openware's controls, its text in the person's language, its command line and MCP server, the
//! way to send a file to another installed app, and one window for each app.

pub mod agent;
pub mod handoff;
pub mod icons;
mod settings;
pub mod single;
pub mod text;
pub mod ui;
pub mod updates;

/// The version this build was packaged as, such as `0.1.47`, or `0.0.0-dev` for a build that was
/// not packaged.
pub fn version() -> &'static str {
    &settings::current().version
}
