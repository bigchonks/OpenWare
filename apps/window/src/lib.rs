//! The desktop window of a browser app. A browser app's desktop version is this program with the
//! app after it in the same file: the shell and the app as the website serves them. The program
//! serves both to its own window with the system's web engine, so the app runs without a
//! connection, kept apart from the shell as in a browser. With a connection it passes account
//! requests on to the website, brings a sign-in back from the person's browser, and installs
//! updates. It takes the files it is started with, and sends a file to another installed app.

mod app;
pub mod browser;
pub mod bundle;
mod calls;
pub mod cli;
pub mod forward;
pub mod handoff;
#[cfg(windows)]
mod loader;
pub mod place;
pub mod policy;
pub mod program;
pub mod serve;
pub mod session;
pub mod shared;
pub mod sign_in;
pub mod tile;
pub mod window;

/// The program's name: the folder each app's data is kept in, and the name its texts go by.
pub const ID: &str = "openware-window";
