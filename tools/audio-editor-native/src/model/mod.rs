//! State the features share: the open project, how its tracks mix, the effects that change it and
//! the generators that add to it, Software Update's state, the settings kept between sessions, and
//! the session that runs commands on them.
//!
//! What only an installed program has is in a module of its own, with another of the same name for
//! a browser page: Software Update and the switch for AI agents.

#[cfg(not(target_arch = "wasm32"))]
pub mod agents;
#[cfg(target_arch = "wasm32")]
#[path = "agents_page.rs"]
pub mod agents;
pub mod band;
pub mod behaviours;
pub mod chosen_clips;
pub mod clip;
pub mod contrast;
pub mod cut_line;
pub mod devices;
pub mod edit;
pub mod effect;
pub mod field;
pub mod generator;
pub mod grid;
pub mod history;
pub mod label;
pub mod label_file;
pub mod macros;
pub mod meters;
pub mod mixing;
pub mod note;
pub mod preferences;
pub mod presets;
pub mod process;
pub mod project;
pub mod project_file;
pub mod punch;
pub mod record_options;
pub mod recording;
pub mod recovery;
pub mod sample_format;
pub mod scale;
pub mod session;
pub mod settings;
pub mod shortcuts;
pub mod spectrogram;
pub mod spectrum;
pub mod state;
pub mod tags;
pub mod timer;
pub mod tool;
pub mod transport;
#[cfg(not(target_arch = "wasm32"))]
pub mod updates;
#[cfg(target_arch = "wasm32")]
#[path = "updates_page.rs"]
pub mod updates;
pub mod view;
