//! The project as the plain data the session's state gives: AudioState in
//! packages/tool-sdk/src/headless/audio.ts.

use crate::model::agents::agents_allowed;
use crate::model::project::{Clip, Project, Selection, Track};
use crate::model::{clip::listed, edit::Clipboard, grid::Grid};
use crate::model::{history::History, history::Step, label::Label, note::Note};
use crate::model::{session::Session, timer::Timer, transport::State, updates::Updates};
use crate::shared::json::Json::{self, Bool, Null, Number};

/// The state of the session's project, Software Update and devices, while `busy` names the
/// command of Software Update running on a worker thread, if one is.
pub fn state(session: &Session, busy: Option<&str>) -> Json {
    let (project, updates) = (&session.project, &session.updates);
    let (selection, transport, grid) = (project.selection, project.transport, project.grid);
    let problem = project.problem.as_deref().map_or(Null, Json::from);
    let last = project.effects.last.as_ref();
    let last = last.map_or(Null, |(effect, _)| effect.name.into());
    let copied = project.clipboard.as_ref().map_or(Null, clipboard);
    let focus = project.focused().map(|at| at as f64);
    let panel = project.view.effects_panel.map(|at| at as f64);
    let timer = project.timer.as_ref().and_then(Timer::phase);
    let moving = Bool(project.move_selection_with_tracks);
    Json::object([
        (
            "project",
            Json::object([
                ("name", project.name.as_str().into()),
                ("rate", Number(project.rate.into())),
                ("modified", Bool(project.modified)),
                ("tempo", Number(grid.tempo)),
                ("timeSignature", time_signature(&grid)),
            ]),
        ),
        ("tracks", project.tracks.iter().map(track).collect()),
        ("selection", selected_time(&selection)),
        ("focus", focus.map_or(Null, Number)),
        (
            "transport",
            Json::object([
                ("state", transport.state.names().0.into()),
                ("position", Number(transport.position(selection.start))),
                ("output", project.output()),
                ("looping", Bool(transport.looping)),
                ("loop", transport.loop_region.map_or(Null, span)),
                ("speed", Number(transport.speed)),
            ]),
        ),
        ("view", view(project)),
        ("tool", project.view.tool.into()),
        ("clipboard", copied),
        ("history", history(&project.history)),
        ("updates", updates.state()),
        ("devices", session.devices.state()),
        ("disabled", disabled(project, updates, busy)),
        ("problem", problem),
        ("preferences", project.preferences.values().clone()),
        (
            "language",
            openware_native::text::language().as_str().into(),
        ),
        ("moveSelectionWithTracks", moving),
        ("syncLock", Bool(project.sync_lock)),
        ("recoverProjects", Bool(project.recovering)),
        ("timer", timer.map_or(Null, Json::from)),
        ("meters", project.meters(&session.devices)),
        ("lastEffect", last),
        ("effectsPanel", panel.map_or(Null, Number)),
        ("shortcuts", session.shortcuts.state()),
        ("macros", session.macros.names()),
        (
            "agents",
            Json::object([("allowed", Bool(agents_allowed()))]),
        ),
    ])
}

fn view(project: &Project) -> Json {
    let (view, grid) = (project.view, project.grid);
    Json::object([
        ("start", Number(view.start)),
        ("end", Number(view.end)),
        ("width", Number(view.width)),
        ("selectionMode", project.selection_mode.into()),
        (
            "spectralSelectionMode",
            project.spectral_selection_mode.into(),
        ),
        ("snap", grid.snap.into()),
        ("snapTo", grid.snap_to().as_str().into()),
        ("timeline", grid.timeline.into()),
        ("continuousScrolling", Bool(project.transport.continuous)),
        ("showClipping", Bool(view.show_clipping)),
        ("showRms", Bool(view.show_rms)),
        ("scrubRuler", Bool(view.scrub_ruler)),
        ("toolbars", view.shown_toolbars().into_iter().collect()),
    ])
}

fn time_signature(grid: &Grid) -> Json {
    let (upper, lower) = (grid.upper.into(), grid.lower.into());
    Json::object([("upper", Number(upper)), ("lower", Number(lower))])
}

/// The selected time and frequencies.
fn selected_time(selection: &Selection) -> Json {
    let time = [
        ("start", Number(selection.start)),
        ("end", Number(selection.end)),
    ];
    Json::object(time.into_iter().chain(selection.band.members()))
}

/// A time range: its start and end.
fn span((start, end): (f64, f64)) -> Json {
    Json::object([("start", Number(start)), ("end", Number(end))])
}

fn history(history: &History) -> Json {
    let step = |step: &Step| {
        let description = ("description", step.description.as_str().into());
        Json::object([("name", step.name.as_str().into()), description])
    };
    let steps = ("steps", history.steps.iter().map(step).collect());
    Json::object([steps, ("current", Number(history.current as f64))])
}

/// The commands whose controls are disabled now: Undo with nothing to undo, Redo likewise, Repeat
/// Last Effect before any effect, Update and Restart until a version can be installed, Rescan Audio
/// Devices while playing, Add Label at Playback Position while not, Render Pitch and Speed while no
/// selected clip has its pitch or speed changed, and every command of Software Update while one
/// runs.
fn disabled(project: &Project, updates: &Updates, busy: Option<&str>) -> Json {
    let history = &project.history;
    let undo = history.undoes().is_none().then_some("history.undo");
    let redo = history.redoes().is_none().then_some("history.redo");
    let repeat = project
        .effects
        .last
        .is_none()
        .then_some("effect.repeat-last");
    let install = (busy.is_some() || !updates.can_install()).then_some("updates.install");
    let check = busy.map(|_| ["help.check-for-updates", "updates.channel"]);
    let playing = project.transport.state != State::Stopped;
    let rescan = playing.then_some("devices.rescan");
    let label = (!playing).then_some("label.add-at-playback");
    let render = (!project.selected_stretched()).then_some("clip.render-pitch-speed");
    let disabled = [undo, redo, repeat, install, rescan, label, render];
    let disabled = disabled.into_iter().flatten();
    disabled
        .chain(check.into_iter().flatten())
        .map(Json::from)
        .collect()
}

fn clipboard(clipboard: &Clipboard) -> Json {
    let tracks = clipboard.tracks.iter().map(|track| Json::from(kind(track)));
    let length = ("length", Number(clipboard.end - clipboard.start));
    Json::object([length, ("tracks", tracks.collect())])
}

/// `track`'s kind: wave (audio), label or time.
fn kind(track: &Track) -> &'static str {
    match track.labels {
        Some(_) => "label",
        None if track.speed.is_some() => "time",
        None if track.notes.is_some() => "note",
        None => "wave",
    }
}

/// What every kind of track gives: its kind, name, selection, collapse and height.
fn track_base(track: &Track) -> [(&'static str, Json); 5] {
    [
        ("kind", kind(track).into()),
        ("name", track.name.as_str().into()),
        ("selected", Bool(track.selected)),
        ("collapsed", Bool(track.collapsed)),
        ("height", Number(track.shown_height())),
    ]
}

fn track(track: &Track) -> Json {
    if let Some(labels) = &track.labels {
        let labels = ("labels", labels.iter().map(Label::to_json).collect());
        return Json::object(track_base(track).into_iter().chain([labels]));
    }
    if let Some(notes) = &track.notes {
        let notes = ("notes", notes.iter().map(Note::to_json).collect());
        return Json::object(track_base(track).into_iter().chain([notes]));
    }
    if let Some(points) = &track.speed {
        let points = ("points", listed(points, (0.0, "speed")));
        return Json::object(track_base(track).into_iter().chain([points]));
    }
    let rate = track.rate();
    let (bottom, top) = (track.scale.bottom.into(), track.scale.top.into());
    let scale = Json::object([("bottom", Number(bottom)), ("top", Number(top))]);
    let clip = |clip: &Clip| {
        let (start, end) = (Number(clip.start), Number(clip.end(rate)));
        Json::object([
            ("name", clip.name.as_str().into()),
            ("start", start),
            ("end", end),
            ("envelope", listed(&clip.envelope, (clip.start, "value"))),
            ("pitch", Number(clip.stretch.pitch)),
            ("speed", Number(clip.stretch.speed)),
        ])
    };
    let members = [
        ("channels", Number(track.channels as f64)),
        ("rate", Number(rate)),
        ("format", track.format.id.into()),
        ("scale", scale),
        ("scaleType", track.scale.kind.into()),
        ("clips", track.clips.iter().map(clip).collect()),
        ("cutLines", track.cut_line_times()),
    ];
    let members = track_base(track).into_iter().chain(members);
    let members = members.chain(track.view_members());
    let realtime = track.realtime.members();
    Json::object(members.chain(track.mix.members()).chain(realtime))
}
