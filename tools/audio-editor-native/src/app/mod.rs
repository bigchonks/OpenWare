//! The interface: how the editor starts, and its main window.

mod arrivals;
mod audio_menu;
mod edit_menu;
mod editor;
mod effect_menu;
mod extra_menu;
mod file_menu;
mod help_menu;
mod lane;
mod menus;
mod message;
mod pen;
mod select_menu;
mod shortcut_rows;
mod timeline;
mod toolbars;
mod track_area;
mod tracks_menu;
mod transport_menu;

pub use editor::Editor;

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
use crate::model::session::{Command, Session};
use crate::shared::json::Json;
use std::{env, path::PathBuf};

/// The files named on the command line, each as a whole path, which another window of the
/// editor that is open already can read as well.
pub fn given_files() -> Vec<PathBuf> {
    let whole = |file: PathBuf| std::path::absolute(&file).unwrap_or(file);
    env::args_os()
        .skip(1)
        .map(PathBuf::from)
        .map(whole)
        .collect()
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

/// The interface's session, as [session] makes it, with the files named on the command line open
/// and then the commands in OPENWARE_SETUP run that this build implements.
pub fn start() -> Session {
    let mut session = session();
    let files = given_files();
    if !files.is_empty() {
        let _ = session.run("open", &workspace::files_argument(&files));
    }
    let setup = env::var("OPENWARE_SETUP").map_or(Json::Null, |setup| {
        Json::parse(&setup).unwrap_or(Json::Null)
    });
    for step in setup.as_array() {
        let command = step.get("command").and_then(Json::as_str);
        if let Some(command) = command.filter(|command| session.implements(command)) {
            let _ = session.run(command, step.get("args").unwrap_or(&Json::Null));
        }
    }
    session
}

/// The session the window uses before it opens anything: it records each command run in the file
/// OPENWARE_COMMAND_LOG names and plays and records on the system's audio devices.
pub fn session() -> Session {
    let log = env::var_os("OPENWARE_COMMAND_LOG").map(PathBuf::from);
    let mut session = new_session(log);
    session.devices = devices::system();
    session
}

/// A session of every command the tool implements, with the shortcuts the menus give them and
/// the changes an earlier session kept, recording each command run in `log` when it is given.
pub fn new_session(log: Option<PathBuf>) -> Session {
    let session = Session::new(commands(), log);
    let factory = shortcut_rows::factory(&session.effects());
    session.with_shortcuts(factory)
}
