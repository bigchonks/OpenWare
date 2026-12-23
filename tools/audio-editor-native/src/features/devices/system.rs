//! The system's audio devices, as its audio host lists them.

use crate::model::devices::{Devices, Found};
use openware_native::audio;

/// The system's audio host and the devices it has, its default devices chosen.
pub fn system() -> Devices {
    Devices::system(audio::system(), scan)
}

/// The names of the devices the system's audio host has now, its default device first: those
/// that play, then those that record.
fn scan() -> Found {
    let audio::Devices {
        playback,
        recording,
    } = audio::devices();
    Found {
        playback,
        recording,
    }
}
