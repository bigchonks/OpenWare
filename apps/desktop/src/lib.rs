//! The Openware app: the desktop program that lists every app of Openware, installs, opens,
//! updates and removes the desktop apps, and opens the browser apps in the browser.

pub mod app;
pub mod cli;
pub mod model;

/// The Openware app's id on the platform: its entry in a release, and the folder its settings are in.
pub const ID: &str = "openware";
