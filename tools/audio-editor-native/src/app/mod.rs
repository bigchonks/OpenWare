//! The interface: how the editor starts, and its main window.

mod arrivals;
mod audio_menu;
#[cfg(not(target_arch = "wasm32"))]
mod desktop;
mod edit_menu;
mod editor;
mod effect_menu;
mod extra_menu;
mod file_menu;
mod help_menu;
mod lane;
mod menus;
mod message;
#[cfg(target_arch = "wasm32")]
mod page;
mod pen;
mod select_menu;
mod shortcut_rows;
mod timeline;
mod toolbars;
mod track_area;
mod tracks_menu;
mod transport_menu;

#[cfg(not(target_arch = "wasm32"))]
use desktop as system;
#[cfg(target_arch = "wasm32")]
use page as system;

use editor::Editor;
pub use system::launch;

use crate::features::record_options;
use crate::features::risset_drum;
use crate::features::spectrogram;
use crate::features::{agents, cut_lines, note_tracks, spectral_edit, spectral_selection};
use crate::features::{
    bass_treble, compressor, echo, edit, effects, export, fades, history, invert, limiter,
    normalize, notch, playback, project, repeat, reverse, selection, shelf, waveform,
};
use crate::features::{change_pitch, change_speed, change_tempo, truncate_silence};
use crate::features::{chirp, dtmf, edit_behaviours, pluck, punch_and_roll, rhythm_track};
use crate::features::{clip_pitch_speed, macros, send_to, shortcuts};
use crate::features::{
    clips, cursor, devices, help, looping, mixing, noise, pass_filters, play_at_speed, preferences,
    remove_special, silence, tone, tracks, updates, workspace, zoom,
};
use crate::model::session::{Command, Log, Session};
use openware_native::app::{self, Window};
use openware_native::text::t;

/// Shows the editor, on a session `start` makes, and the files later starts hand to `window`.
/// Returns when the window closes, at once in a browser.
fn show(start: impl FnOnce() -> Session + 'static, window: system::Window) -> Result<(), String> {
    let frame = Window {
        title: t("Audio editor"),
        size: [1024.0, 640.0],
        // Ctrl+X, Ctrl+C and Ctrl+V cut, copy and paste audio; the editor hands them to text fields.
        clipboard_shortcuts: false,
    };
    app::run(frame, |context| Editor::new(start(), window, context))
}

/// Every command the tool implements, which the interface runs and the headless session answers.
pub fn commands() -> Vec<Command> {
    let effect_list = effect_commands();
    let features = [
        &workspace::COMMANDS[..],
        &waveform::COMMANDS,
        &waveform::SCALE_COMMANDS,
        &spectrogram::COMMANDS,
        &spectral_selection::COMMANDS,
        &spectral_edit::COMMANDS,
        &cut_lines::COMMANDS,
        &note_tracks::COMMANDS,
        &agents::COMMANDS,
        &selection::COMMANDS,
        &selection::SELECT_COMMANDS,
        &selection::SNAP_COMMANDS,
        &selection::TOOL_COMMANDS,
        &waveform::DRAW_COMMANDS,
        &export::COMMANDS,
        &send_to::COMMANDS,
        &edit::COMMANDS,
        &playback::COMMANDS,
        &playback::RECORD_COMMANDS,
        &zoom::COMMANDS,
        &zoom::BEATS_COMMANDS,
        &history::COMMANDS,
        &project::COMMANDS,
        &remove_special::COMMANDS,
        &play_at_speed::COMMANDS,
        &clips::COMMANDS,
        &clip_pitch_speed::COMMANDS,
        &clips::MOVE_COMMANDS,
        &clips::ALIGN_COMMANDS,
        &clips::LABELED_COMMANDS,
        &clips::ENVELOPE_COMMANDS,
        &updates::COMMANDS,
        &help::COMMANDS,
        &cursor::COMMANDS,
        &tracks::COMMANDS,
        &tracks::FOCUS_COMMANDS,
        &tracks::CHANNEL_COMMANDS,
        &tracks::FORMAT_COMMANDS,
        &tracks::LABEL_COMMANDS,
        &mixing::COMMANDS,
        &devices::COMMANDS,
        &looping::COMMANDS,
        &preferences::COMMANDS,
        &edit_behaviours::COMMANDS,
        &record_options::COMMANDS,
        &punch_and_roll::COMMANDS,
        &shortcuts::COMMANDS,
        &macros::COMMANDS,
        &[shortcut_rows::KEYBOARD_SHORTCUTS],
        &effect_list,
    ];
    features.concat()
}

/// Effect, generator and analyzer commands, in menu order.
fn effect_commands() -> Vec<Command> {
    let lists = [
        &effects::COMMANDS[..],
        &effects::REALTIME_COMMANDS,
        &invert::COMMANDS,
        &fades::COMMANDS,
        &reverse::COMMANDS,
        &normalize::COMMANDS,
        &repeat::COMMANDS,
        &echo::COMMANDS,
        &compressor::COMMANDS,
        &limiter::COMMANDS,
        &pass_filters::COMMANDS,
        &notch::COMMANDS,
        &shelf::COMMANDS,
        &bass_treble::COMMANDS,
        &tone::COMMANDS,
        &noise::COMMANDS,
        &silence::COMMANDS,
        &chirp::COMMANDS,
        &dtmf::COMMANDS,
        &pluck::COMMANDS,
        &rhythm_track::COMMANDS,
        &risset_drum::COMMANDS,
        &truncate_silence::COMMANDS,
        &change_speed::COMMANDS,
        &change_tempo::COMMANDS,
        &change_pitch::COMMANDS,
    ];
    lists.concat()
}

/// A session of every command the tool implements, with the shortcuts the menus give them and
/// the changes an earlier session kept, recording each command run with `log` when it is given.
pub fn new_session(log: Option<Log>) -> Session {
    let session = Session::new(commands(), log);
    let factory = shortcut_rows::factory(&session.effects());
    session.with_shortcuts(factory)
}
