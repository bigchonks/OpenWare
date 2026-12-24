//! What the platform gives every native tool: its version, in-app updates, Openware's icons,
//! Openware's controls, its text in the person's language, its command line and MCP server, the
//! way to send a file to another installed app, one window for each app, and long work that does not
//! hold up the interface.
//!
//! It compiles for a browser page too, without what only an installed program has: updates, the
//! command line and MCP server, sending files to installed apps and the one window. There the
//! `agent` module answers Openware's assistant.

#[cfg(any(target_arch = "wasm32", test))]
mod access;
#[cfg(not(target_arch = "wasm32"))]
pub mod agent;
#[cfg(all(target_arch = "wasm32", feature = "files"))]
#[path = "agent/page.rs"]
pub mod agent;
#[cfg(feature = "app")]
pub mod app;
#[cfg(feature = "audio")]
pub mod audio;
pub mod clock;
#[cfg(feature = "files")]
pub mod files;
#[cfg(not(target_arch = "wasm32"))]
pub mod handoff;
pub mod icons;
#[cfg(target_arch = "wasm32")]
mod page;
mod settings;
#[cfg(not(target_arch = "wasm32"))]
pub mod single;
pub mod store;
pub mod task;
pub mod text;
pub mod ui;
#[cfg(not(target_arch = "wasm32"))]
pub mod updates;

/// The version this build was packaged as, such as `0.1.47`, or `0.0.0-dev` for a build that was
/// not packaged.
pub fn version() -> &'static str {
    &settings::current().version
}
