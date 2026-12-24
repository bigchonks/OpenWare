//! The Openware app: the website's own interface in a window of its own, served by this program,
//! which also installs, opens, updates and removes the apps on the computer.

pub mod cli;
pub mod hub;
pub mod model;

/// The Openware app's id on the platform: its entry in a release, and the folder its settings are in.
pub const ID: &str = "openware";
