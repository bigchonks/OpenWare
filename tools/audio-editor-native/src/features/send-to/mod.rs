//! Sending audio to another installed Openware app, which opens with it (audio.send-to): the
//! selected audio, the selected tracks, each as a file of its own, one track, or the whole project.

#[cfg(test)]
mod tests;

use crate::model::project::{Project, Track};
use crate::model::session::{Command, Request, Session};
use crate::model::tool::TOOL;
use crate::shared::decode;
use crate::shared::json::Json;
use eframe::egui::{Id, Ui};
use openware_native::clock::{Duration, Instant};
use openware_native::files;
use openware_native::handoff::{self, Target};
use openware_native::text::t;
use openware_native::ui;
use std::path::Path;

pub const COMMANDS: [Command; 1] = [Command::on_session("file.send-to", send_to)];

/// Whether the menus have items that send.
pub const SENDS: bool = true;

/// How long the open Send To menu keeps the apps it read from the disk.
const FRESH: Duration = Duration::from_secs(1);

/// What File > Send To sends.
#[derive(Clone, Copy, Debug, PartialEq)]
enum What {
    /// The selected time of the selected tracks, mixed, as one file.
    Selection,
    /// Each selected track whole, as a file of its own.
    Tracks,
    /// The mix of the whole project, as one file.
    Project,
}

impl What {
    /// In the order of the menu.
    const ALL: [What; 3] = [What::Selection, What::Tracks, What::Project];

    /// The command's `what`, the whole project when it is left out.
    fn read(args: &Json) -> Result<What, String> {
        match args.get("what").and_then(Json::as_str) {
            None | Some("project") => Ok(What::Project),
            Some("selection") => Ok(What::Selection),
            Some("tracks") => Ok(What::Tracks),
            Some(other) => Err(format!("{other} is not something to send.")),
        }
    }

    const fn id(self) -> &'static str {
        match self {
            What::Selection => "selection",
            What::Tracks => "tracks",
            What::Project => "project",
        }
    }

    /// Its item in File > Send To.
    const fn name(self) -> &'static str {
        match self {
            What::Selection => "Selected Audio",
            What::Tracks => "Selected Tracks",
            What::Project => "Entire Project",
        }
    }
}

/// One file of a send: its name, and the track it holds alone, or the mix of the selection or of
/// the whole project.
#[derive(Debug, PartialEq)]
struct Piece {
    name: String,
    track: Option<usize>,
    selection: bool,
}

/// The name Export Audio gives its file by default, as WAV: the one a sent mix has.
fn file_name(project: &Project) -> String {
    format!("{}.wav", project.title())
}

/// Whether a track holds audio that a file can carry: not a label track and not a note track.
fn holds_audio(track: &Track) -> bool {
    track.labels.is_none() && track.notes.is_none()
}

/// The tracks Selected Tracks sends: the selected tracks that hold audio, with their indices.
fn selected(project: &Project) -> impl Iterator<Item = (usize, &Track)> {
    let tracks = project.tracks.iter().enumerate();
    tracks.filter(|(_, track)| track.selected && holds_audio(track))
}

/// Why `what` cannot be sent now, which is also why its item in the menu is disabled.
fn nothing(project: &Project, what: What) -> Option<&'static str> {
    if project.tracks.is_empty() {
        return Some("There is no audio to send.");
    }
    let timed = project.selection.end > project.selection.start;
    let chosen = project.tracks.iter().any(|track| track.selected);
    match what {
        What::Selection if !timed || !chosen => Some("Select the audio to send first."),
        What::Tracks if selected(project).next().is_none() => {
            Some("Select the tracks to send first.")
        }
        _ => None,
    }
}

/// The files `what` makes, in the order they are sent. A selected track is sent whether it is
/// heard in the mix or not: the person chose the track, and Mute and Solo are about the mix.
fn pieces(project: &Project, what: What) -> Result<Vec<Piece>, String> {
    if let Some(problem) = nothing(project, what) {
        return Err(problem.to_string());
    }
    if what != What::Tracks {
        let piece = Piece {
            name: file_name(project),
            track: None,
            selection: what == What::Selection,
        };
        return Ok(vec![piece]);
    }
    let piece = |(at, track): (usize, &Track)| Piece {
        name: format!("{}.wav", track.name),
        track: Some(at),
        selection: true,
    };
    Ok(selected(project).map(piece).collect())
}

/// The track the command's `track` names, when it is given. It goes with no `what` or with tracks.
fn track_named(args: &Json) -> Result<Option<usize>, String> {
    let Some(track) = args.get("track") else {
        return Ok(None);
    };
    match args.get("what").and_then(Json::as_str) {
        None | Some("tracks") => Ok(Some(track.as_index().unwrap_or(usize::MAX))),
        Some(other) => Err(format!("A track is sent whole, not as {other}.")),
    }
}

/// Whether the track at `at` has audio to send: an audio track with a clip.
fn sendable(project: &Project, at: usize) -> bool {
    let track = project.tracks.get(at);
    track.is_some_and(|track| holds_audio(track) && !track.clips.is_empty())
}

/// The file of the track at `at` alone, whether the track is selected or not.
fn track_piece(project: &Project, at: usize) -> Result<Piece, String> {
    if !sendable(project, at) {
        return Err("There is no audio to send.".to_string());
    }
    Ok(Piece {
        name: format!("{}.wav", project.tracks[at].name),
        track: Some(at),
        selection: true,
    })
}

/// Exports a piece to `path` as Export Audio does by default. A track goes alone, over its whole
/// length, with its gain, pan and effects, also when it is muted or another track is soloed: for
/// the time of the export it is the only selected track, selected from 0 s to its end, and no
/// track is muted or soloed. Afterwards the selection, Mute and Solo are as they were.
fn write(session: &mut Session, piece: &Piece, path: &str) -> Result<(), String> {
    let range = match piece.selection {
        true => Json::object([("range", "selection".into())]),
        false => Json::Null,
    };
    let args = Json::object([("path", path.into()), ("options", range)]);
    let Some(at) = piece.track else {
        return session.run_step("save", &args).map(|_| ());
    };
    let project = &mut session.project;
    let state = |track: &Track| (track.selected, track.mix.mute, track.mix.solo);
    let kept: Vec<(bool, bool, bool)> = project.tracks.iter().map(state).collect();
    let span = (project.selection.start, project.selection.end);
    for (index, track) in project.tracks.iter_mut().enumerate() {
        (track.selected, track.mix.mute, track.mix.solo) = (index == at, false, false);
    }
    let end = project.tracks.get(at).map_or(0.0, Track::end);
    (project.selection.start, project.selection.end) = (0.0, end);
    let written = session.run_step("save", &args);
    let project = &mut session.project;
    for (track, was) in project.tracks.iter_mut().zip(kept) {
        (track.selected, track.mix.mute, track.mix.solo) = was;
    }
    (project.selection.start, project.selection.end) = span;
    written.map(|_| ())
}

/// A sent file as the command's result lists it: its name, the length of its audio and its path.
fn listed(file: &Path) -> Json {
    let audio = files::read(file).ok().and_then(|bytes| decode::wav(&bytes));
    let seconds = audio.map_or(0.0, |audio| {
        let frames = audio.channels.first().map_or(0, Vec::len);
        frames as f64 / f64::from(audio.rate.max(1))
    });
    let name = file.file_name().unwrap_or_default().to_string_lossy();
    Json::object([
        ("name", name.as_ref().into()),
        ("seconds", Json::Number(seconds)),
        ("path", file.to_string_lossy().as_ref().into()),
    ])
}

/// Sends audio to the installed app `app`, as File > Send To does: `what` is selection, tracks or
/// project, the default, or `track` names one track to send whole, as its Track menu does. The
/// files are WAV as Export Audio makes them by default, written where Openware gives files that
/// are sent, and the app is started with them. Resolves with the app and each file's name, length
/// and path. Nothing to send, or an app that is not installed or does not open the files, is a
/// problem, and nothing is written.
fn send_to(session: &mut Session, args: &Json) -> Result<Json, String> {
    let app = args.get("app").and_then(Json::as_str);
    let app = app.ok_or("Name the app to send to with app.")?;
    let pieces = match track_named(args)? {
        Some(at) => vec![track_piece(&session.project, at)?],
        None => pieces(&session.project, What::read(args)?)?,
    };
    let names: Vec<&str> = pieces.iter().map(|piece| piece.name.as_str()).collect();
    let first = names.first().copied().unwrap_or_default();
    let target = handoff::targets_for(TOOL, &names)
        .into_iter()
        .find(|target| target.id == app)
        .ok_or_else(|| format!("{app} is not an installed app that opens {first}."))?;
    let files = handoff::files_for(TOOL, &names)
        .map_err(|error| format!("{first} cannot be written: {error}"))?;
    for (piece, file) in pieces.iter().zip(&files) {
        write(session, piece, &file.to_string_lossy())?;
    }
    let paths: Vec<&Path> = files.iter().map(|file| file.as_path()).collect();
    handoff::send_all(&target, &paths)
        .map_err(|error| format!("{} could not be started: {error}", target.name))?;
    let sent: Vec<Json> = paths.iter().map(|file| listed(file)).collect();
    Ok(Json::object([
        ("app", target.id.as_str().into()),
        ("files", Json::Array(sent)),
    ]))
}

/// The installed apps the open menu lists for `file`, read from the disk once a second.
#[derive(Clone)]
struct Listed {
    at: Instant,
    file: String,
    apps: Vec<Target>,
}

/// The installed Openware apps that open `file`, as the Send To menu lists them while it is open.
fn installed(ui: &Ui, file: &str) -> Vec<Target> {
    let id = Id::unique("Send To apps");
    let kept: Option<Listed> = ui.data(|data| data.get_temp(id));
    if let Some(kept) = kept.filter(|kept| kept.file == file && kept.at.elapsed() < FRESH) {
        return kept.apps;
    }
    let listed = Listed {
        at: Instant::now(),
        file: file.to_string(),
        apps: handoff::targets_for(TOOL, &[file]),
    };
    ui.data_mut(|data| data.insert_temp(id, listed.clone()));
    listed.apps
}

/// One item for each installed Openware app that opens the WAV files a send makes, named after the
/// app, or No other Openware app installed, disabled, when there is none; the id of the app chosen.
fn app_items(ui: &mut Ui, file: &str) -> Option<String> {
    let apps = installed(ui, file);
    if apps.is_empty() {
        let none = |ui: &mut Ui| ui::menu_item(ui, &t("No other Openware app installed"), None);
        ui.add_enabled_ui(false, none);
    }
    let mut chosen = None;
    for app in apps {
        if ui::menu_item(ui, &app.name, None).clicked() {
            chosen = Some(app.id);
        }
    }
    chosen
}

/// A submenu called `name` of the installed apps, disabled unless `enabled`; the command that
/// sends `sent`, the rest of its arguments, to the app chosen.
fn app_menu(ui: &mut Ui, name: &str, enabled: bool, sent: (&'static str, Json)) -> Option<Request> {
    let file = "audio.wav";
    let mut chosen = None;
    let menu = |ui: &mut Ui| ui::submenu(ui, name, |ui| chosen = app_items(ui, file));
    ui.add_enabled_ui(enabled, menu);
    let app = chosen?;
    let args = [("app", app.as_str().into()), sent];
    Some(("file.send-to", Json::object(args)))
}

fn sends(what: What) -> (&'static str, Json) {
    ("what", what.id().into())
}

/// File > Send To: Selected Audio, Selected Tracks and Entire Project, each a submenu of the
/// installed apps and disabled while it has nothing to send.
pub fn send_to_menu(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    ui::submenu(ui, &t("Send To"), |ui| {
        for what in What::ALL {
            let enabled = nothing(project, what).is_none();
            requests.extend(app_menu(ui, &t(what.name()), enabled, sends(what)));
        }
    });
}

/// Send Selected Audio To and Send Selected Tracks To, as a right-click on a track's audio shows
/// them: each a submenu of the installed apps, disabled while it has nothing to send. Then the
/// command of the app chosen.
pub fn selection_items(ui: &mut Ui, project: &Project) -> Option<Request> {
    let items = [
        ("Send Selected Audio To", What::Selection),
        ("Send Selected Tracks To", What::Tracks),
    ];
    let mut chosen = None;
    for (name, what) in items {
        let enabled = nothing(project, what).is_none();
        chosen = app_menu(ui, &t(name), enabled, sends(what)).or(chosen);
    }
    chosen
}

/// Send Track To in the Track menu of the audio track at `index`: a submenu of the installed
/// apps, disabled while the track has no clip. Then the command of the app chosen, which sends
/// that track alone.
pub fn track_item(ui: &mut Ui, project: &Project, index: usize) -> Option<Request> {
    let sent = ("track", Json::Number(index as f64));
    let enabled = sendable(project, index);
    app_menu(ui, &t("Send Track To"), enabled, sent)
}
