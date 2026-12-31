//! The main window, top to bottom: the menu bar, the Timeline, the track area, the bottom row of
//! toolbars and the status bar, with a dialog or an alert over them while one is open.

use super::{arrivals, effect_menu::EffectWindows, menus, menus::Opens, toolbars::*};
use super::{message::message, shortcut_rows, system, track_area};
use crate::features::export::{self, ExportDialog, Outcome};
use crate::features::macros::MacroManager;
use crate::features::updates::{self, SoftwareUpdate};
use crate::features::{agents, clip_pitch_speed, note_tracks, waveform, workspace};
use crate::features::{clips, devices, help, history, mixer, playback, preferences, project};
use crate::features::{edit_behaviours, record_options, spectral_edit, spectrogram, tracks};
use crate::model::{project::Project, session::Request, session::Session};
use crate::shared::keys::show_shortcuts;
use eframe::egui::{self, Context, Event, Id, Key, OutputCommand, RawInput, Ui};
use openware_native::{app::TEXT_KEYS_COME, ui};
use std::path::PathBuf;

pub(super) struct Editor {
    session: Session,
    /// The Export Audio dialog while it is open.
    export: Option<ExportDialog>,
    /// The folder the last export went to.
    export_folder: Option<String>,
    /// True while the History dialog is open.
    history: bool,
    /// True while the Mixer is open.
    mixer: bool,
    /// What the Save changes? dialog asks about while it is open.
    asking: Option<project::Action>,
    /// The project's save dialog, while one is open.
    saving: project::Saving,
    software_update: SoftwareUpdate,
    /// The dialog of the Help menu, while one is open.
    help: help::Window,
    /// An effect's dialog, or the No audio selected message, while one is open.
    effect: EffectWindows,
    /// The time the play head last moved on in real time, while playing.
    clock: Option<f64>,
    /// Sends what plays to the playback device, and takes what the recording device hears into
    /// the recording.
    streams: devices::Streams,
    /// Answers AI agents in this window while the person lets them in.
    live: agents::Live,
    /// The Macro Manager and the Macros Palette, while open.
    macros: MacroManager,
    /// The editor's one window, as later starts of the editor reach it.
    window: system::Window,
    /// The project file a later start gave, while Save changes? asks before it opens.
    arrived: Option<PathBuf>,
}

impl Editor {
    pub(super) fn new(session: Session, window: system::Window, context: &Context) -> Editor {
        ui::install(context);
        Editor {
            session,
            export: None,
            export_folder: None,
            history: false,
            mixer: false,
            asking: None,
            saving: project::Saving::default(),
            software_update: SoftwareUpdate::default(),
            help: help::Window::default(),
            effect: EffectWindows::default(),
            clock: None,
            streams: devices::Streams::default(),
            live: agents::Live::default(),
            macros: MacroManager::default(),
            window,
            arrived: None,
        }
    }
}

impl eframe::App for Editor {
    /// Hands Ctrl+X, Ctrl+C and Ctrl+V to the text field with the keyboard focus as a cut, copy and
    /// paste of text; elsewhere they cut, copy and paste audio. A browser hands the text on itself.
    fn raw_input_hook(&mut self, context: &egui::Context, input: &mut RawInput) {
        if !TEXT_KEYS_COME && context.text_edit_focused() && !preferences::capturing_keys(context) {
            let copied = &copied_text(context);
            input
                .events
                .iter_mut()
                .for_each(|event| edit_text(event, copied));
        }
    }

    fn ui(&mut self, ui: &mut Ui, _frame: &mut eframe::Frame) {
        self.live.pump(ui.ctx(), &mut self.session, system::session);
        // While a dialog is open, the main window's shortcuts wait.
        let pressed = !self.dialog_open(ui) && !tracks::track_dialog_open(ui.ctx());
        let session = &mut self.session;
        let mut requests = Vec::new();
        show_shortcuts(ui.ctx(), &session.shortcuts);
        let modified = session.project.modified;
        let (arrived, waiting) = arrivals::take(&self.window, ui.ctx(), modified);
        requests.extend(arrived);
        if waiting.is_some() {
            (self.asking, self.arrived) = (Some(project::Action::Open), waiting);
        }
        let pressed = pressed.then(|| shortcuts(ui, session, &mut requests));
        let chosen = menus::menu_bar(ui, session, &mut requests);
        toolbar_row(ui, session, &mut requests);
        status_bar(ui, &session.project);
        bottom_row(ui, &session.project, &mut requests);
        let clicked = track_area::show(ui, &mut session.project, &mut requests);
        requests.extend(export(ui, &mut self.export, &mut self.export_folder));
        requests.extend(export::metadata_dialog(ui, &session.project));
        let steps = &session.project.history;
        requests.extend(history::history_dialog(ui, steps, &mut self.history));
        let tracks = &session.project.tracks;
        requests.extend(mixer::mixer_dialog(ui, tracks, &mut self.mixer));
        let busy = session.busy();
        requests.extend(self.software_update.show(ui, &session.updates, busy));
        self.help.show(ui, shortcut_rows::rows, &session.devices);
        let devices = &session.devices;
        requests.extend(preferences::preferences_dialog(
            ui,
            &session.project,
            devices,
            &session.shortcuts,
        ));
        tracks::track_dialogs(ui, pressed.is_some(), &session.project, &mut requests);
        playback::timer_dialogs(ui, &session.project, &mut requests);
        requests.extend(record_options::sound_activation_dialog(ui));
        requests.extend(spectrogram::settings_dialog(ui));
        requests.extend(clip_pitch_speed::pitch_speed_dialog(ui, &session.project));
        self.effect.show(ui, &mut session.project, &mut requests);
        requests.extend(self.macros.show(ui, session));
        alert(ui, &mut session.project);
        project::recover_dialog(ui, session);
        let answered =
            project::save_changes_dialog(ui, session, &mut self.asking, &mut self.saving);
        let answered = answered.or(self.saving.finish(session));
        project::ask_before_closing(ui, &session.project, &mut self.asking);
        before_running(ui, &session.project, &mut requests);
        requests.extend(edit_behaviours::label_name_dialog(ui));
        for (command, args) in &requests {
            // A problem shows as the project's alert, or in Software Update's.
            session.start(command, args);
        }
        tracks::open_menu(ui.ctx(), &requests, &session.project);
        self.software_update.finish(ui, session);
        let waiting = self.streams.waiting(&session.project);
        playback::run_clock(ui, &mut session.project, &mut self.clock, waiting);
        self.streams.follow(&mut session.project, &session.devices);
        if waiting && !self.streams.waiting(&session.project) {
            // A browser names its microphones once the person allowed them.
            session.devices.rescan();
        }
        let arrived = self
            .arrived
            .take_if(|_| self.asking.is_none() && !self.saving.holds_action());
        match (answered, arrived) {
            (Some(project::Action::Open), Some(file)) => arrivals::open(session, &file),
            (Some(action), _) => project::go_ahead(session, action, ui, workspace::choose_and_open),
            (None, _) => {}
        }
        if let Some(opens) = pressed.flatten().or(chosen).or(clicked) {
            self.open(opens, ui);
        }
        self.take_chosen(ui);
    }

    /// Starts the version Update and Restart installed, as the window closes.
    fn on_exit(&mut self, _gl: Option<&eframe::glow::Context>) {
        updates::restart(&self.session.updates);
    }
}

impl Editor {
    /// Takes up what the person chose in the system's file dialogs that [`Editor::open`] opened.
    fn take_chosen(&mut self, ui: &Ui) {
        let session = &mut self.session;
        if let Some(action) = self.saving.finish(session) {
            project::go_ahead(session, action, ui, workspace::choose_and_open);
        }
        workspace::take_chosen(session);
        tracks::take_chosen_labels(session);
        note_tracks::take_chosen_midi(session);
    }

    /// Opens what a menu item, shortcut or track-area click asks for.
    fn open(&mut self, opens: Opens, ui: &Ui) {
        let session = &mut self.session;
        match opens {
            Opens::ImportAudio => workspace::choose_and_import(session),
            Opens::LabelFile(file) => tracks::choose_label_file(file),
            Opens::MidiFile(file) => note_tracks::choose_midi_file(session, file),
            Opens::ExportAudio => {
                let folder = self.export_folder.as_deref();
                self.export = Some(ExportDialog::new(&session.project, folder));
                ui.ctx().request_repaint();
            }
            Opens::History => self.history = true,
            Opens::Mixer => self.mixer = true,
            Opens::SoftwareUpdate => self.software_update.open(),
            Opens::Help(dialog) => self.help.open(dialog),
            Opens::Effect(effect) => {
                effect.select_audio(&mut session.project);
                self.effect.open(effect, &session.project);
            }
            Opens::Analysis(name, command) => self.effect.analyze(session, name, command),
            Opens::Beside(name) => self.effect.open_beside(name, &session.project),
            Opens::MacroManager => self.macros.open(),
            Opens::MacroPalette => self.macros.open_palette(),
            Opens::Project(action) => {
                let dialogs = (workspace::choose_and_open as fn(&mut _), &mut self.saving);
                self.asking = project::carry_out(session, action, ui, dialogs);
            }
        }
    }

    /// Whether a dialog over the main window is open.
    fn dialog_open(&self, ui: &Ui) -> bool {
        let dialogs = [
            self.software_update.open,
            self.help.is_open(),
            self.effect.is_open() || crate::features::effects::editing_realtime(ui),
            playback::timer_open(ui, &self.session.project) || export::editing_tags(ui),
            self.session.project.recovering || workspace::importing(ui),
            self.macros.is_open(),
            preferences::preferences_open(ui) || edit_behaviours::naming_label(ui.ctx()),
            record_options::setting_level(ui.ctx()) || spectrogram::editing_settings(ui.ctx()),
            clip_pitch_speed::dialog_open(ui.ctx()),
        ];
        self.export.is_some() || self.asking.is_some() || dialogs.contains(&true)
    }
}

/// What the main window's shortcuts ask for, as menus::shortcuts gives it, and the label that
/// typing adds while Typing Creates New Labels is on.
fn shortcuts(ui: &Ui, session: &Session, requests: &mut Vec<Request>) -> Option<Opens> {
    let project = &session.project;
    playback::transport_keys(ui, project, requests);
    let opens = menus::shortcuts(ui, session, requests);
    tracks::type_to_label(ui, project, requests);
    opens
}

/// Readies what the commands of `requests` open for typing once they run, a clip's name for
/// Rename Clip, its Pitch and Speed dialog, or a new label's text, or the dialog that names the
/// label, and keeps the text a text field cut or copied this frame.
fn before_running(ui: &Ui, project: &Project, requests: &mut Vec<Request>) {
    keep_copied_text(ui);
    clips::begin_rename(ui.ctx(), project, requests);
    clip_pitch_speed::begin_dialog(ui.ctx(), project, requests);
    edit_behaviours::name_new_labels(ui.ctx(), project, requests);
    tracks::begin_label_text(ui.ctx(), requests, project);
}

/// A cut, copy or paste of text in place of the key press of Ctrl+X, Ctrl+C or Ctrl+V.
fn edit_text(event: &mut Event, copied: &str) {
    let Event::Key {
        key,
        pressed: true,
        modifiers,
        ..
    } = *event
    else {
        return;
    };
    *event = match key {
        Key::X if modifiers.command_only() => Event::Cut,
        Key::C if modifiers.command_only() => Event::Copy,
        Key::V if modifiers.command_only() => Event::Paste(copied.to_string()),
        _ => return,
    };
}

fn copied_id() -> Id {
    Id::unique("copied text")
}

/// The text last cut or copied in a text field, which Ctrl+V pastes into one.
pub(super) fn copied_text(context: &Context) -> String {
    let copied = context.data(|data| data.get_temp::<String>(copied_id()));
    copied.unwrap_or_default()
}

/// Keeps the text a text field cut or copied this frame, for Ctrl+V to paste.
fn keep_copied_text(ui: &Ui) {
    let text = |command: &OutputCommand| match command {
        OutputCommand::CopyText(text) => Some(text.clone()),
        _ => None,
    };
    let last = ui
        .ctx()
        .output(|output| output.commands.iter().rev().find_map(text));
    if let Some(text) = last {
        ui.data_mut(|data| data.insert_temp(copied_id(), text));
    }
}

/// The Export Audio dialog while it is open, and the save its Export asks for. Export and Cancel
/// close it; Export keeps its folder for the next export.
fn export(
    ui: &Ui,
    dialog: &mut Option<ExportDialog>,
    folder: &mut Option<String>,
) -> Option<Request> {
    let outcome = dialog.as_mut()?.show(ui);
    if let Outcome::Open = outcome {
        return None;
    }
    let closed = dialog.take()?;
    let Outcome::Export(request) = outcome else {
        return None;
    };
    *folder = Some(closed.folder);
    Some(request)
}

/// The alert that shows a problem, such as a file that cannot be read, until OK or Escape.
fn alert(ui: &mut Ui, project: &mut Project) {
    let Some(problem) = project.problem.clone() else {
        return;
    };
    let title = waveform::titled(&problem).or(spectral_edit::titled(&problem));
    if message(ui, title, &problem) {
        project.problem = None;
    }
}
