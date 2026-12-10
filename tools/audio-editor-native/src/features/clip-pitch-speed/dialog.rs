//! The Pitch and Speed dialog of a clip, which changes the clip as its values are typed, and the
//! Clip pitch and Clip speed buttons of the clip's title bar, which open it.

use super::{CENTS, SEMITONES, SPEED, cents_of, semitones_of};
use crate::model::clip::{PITCH_SPEED_DIALOG, Stretch};
use crate::model::project::{Clip, Project};
use crate::model::session::Request;
use crate::shared::json::Json::{self, Bool, Number};
use crate::shared::json::set;
use eframe::egui::{Context, Id, Response, Ui};
use openware_native::text::{t, t_with};
use openware_native::ui;
use std::ops::RangeInclusive;

/// The gap above the dialog's Close button.
const CLOSE_GAP: &str = "space-4";

/// The values the dialog shows.
#[derive(Clone, Copy)]
struct Values {
    semitones: f64,
    cents: f64,
    speed: f64,
    voice: bool,
}

impl Values {
    fn of(stretch: Stretch) -> Values {
        Values {
            semitones: semitones_of(stretch.pitch),
            cents: cents_of(stretch.pitch),
            speed: stretch.speed,
            voice: stretch.voice,
        }
    }

    /// The arguments of clip.pitch-speed that set the clip `clip` names to these values.
    fn args(self, (track, clip): (usize, usize)) -> Json {
        Json::object([
            ("track", Number(track as f64)),
            ("clip", Number(clip as f64)),
            ("semitones", Number(self.semitones)),
            ("cents", Number(self.cents)),
            ("speed", Number(self.speed)),
            ("optimizeForVoice", Bool(self.voice)),
        ])
    }
}

/// The open dialog: its clip by track and index, the values it shows, and whether one of them is
/// being dragged, which changes the clip once the drag ends.
#[derive(Clone, Copy)]
struct Open {
    clip: (usize, usize),
    values: Values,
    dragging: bool,
}

/// What the person did to the dialog's values in a frame.
struct Edit {
    /// A value changed by typing, a key or the end of a drag: the clip changes to match.
    changed: bool,
    dragging: bool,
}

fn open_id() -> Id {
    Id::unique("pitch and speed dialog")
}

/// Whether the Pitch and Speed dialog is open.
pub fn dialog_open(context: &Context) -> bool {
    context.data(|data| data.get_temp::<Open>(open_id()).is_some())
}

/// Takes the requests for the dialog out of `requests` and opens it for the clip the last one
/// names, else for the first clip the selection is in; with neither it stays closed.
pub fn begin_dialog(context: &Context, project: &Project, requests: &mut Vec<Request>) {
    let asked = |(command, _): &Request| *command == PITCH_SPEED_DIALOG;
    let Some((_, args)) = requests.iter().rfind(|request| asked(request)).cloned() else {
        return;
    };
    requests.retain(|request| !asked(request));
    let named = project.named_clip(&args).ok().flatten();
    let first = || project.selected_clips().first().copied();
    if let Some(clip) = named.or_else(first) {
        let values = Values::of(project.clip(clip).stretch);
        let open = Open {
            clip,
            values,
            dragging: false,
        };
        context.data_mut(|data| data.insert_temp(open_id(), open));
    }
}

/// The Pitch and Speed dialog while it is open, named after its clip, such as Pitch and Speed -
/// tone: Semitones, Cents, Speed (%), Optimize for voice and Close, which Escape also presses.
/// Then the change of the clip its values ask for.
pub fn pitch_speed_dialog(ui: &Ui, project: &Project) -> Option<Request> {
    let mut open = ui.data(|data| data.get_temp::<Open>(open_id()))?;
    let (track, at) = open.clip;
    let Some(clip) = project
        .tracks
        .get(track)
        .and_then(|track| track.clips.get(at))
    else {
        ui.data_mut(|data| data.remove::<Open>(open_id()));
        return None;
    };
    if !open.dragging {
        open.values = Values::of(clip.stretch);
    }
    let title = t_with("Pitch and Speed - {clip}", &[("clip", &clip.name)]);
    let shown = ui::dialog(ui.ctx(), &title, |ui| {
        let edit = fields(ui, &mut open.values);
        ui.add_space(ui::size(CLOSE_GAP));
        (edit, ui::button(ui, &t("Close")).clicked())
    });
    let (edit, closed) = shown.inner;
    if closed || shown.dismissed {
        ui.data_mut(|data| data.remove::<Open>(open_id()));
        return None;
    }
    open.dragging = edit.dragging;
    ui.data_mut(|data| data.insert_temp(open_id(), open));
    let change = ("clip.pitch-speed", open.values.args(open.clip));
    edit.changed.then_some(change)
}

fn range((low, high): (f64, f64)) -> RangeInclusive<f64> {
    low..=high
}

/// The dialog's fields for `values`; what the person did to them.
fn fields(ui: &mut Ui, values: &mut Values) -> Edit {
    let responses = ui::form(ui, &t("Pitch and Speed"), |form| {
        [
            (t("Semitones"), &mut values.semitones, SEMITONES),
            (t("Cents"), &mut values.cents, CENTS),
            (t("Speed (%)"), &mut values.speed, SPEED),
        ]
        .map(|(name, value, limits)| form.number(ui::Number::new(&name, value, range(limits))))
        .into_iter()
        .chain([form.checkbox(&t("Optimize for voice"), &mut values.voice)])
        .collect::<Vec<Response>>()
    });
    let ended = |response: &Response| response.changed() && !response.dragged();
    Edit {
        changed: responses
            .iter()
            .any(|response| ended(response) || response.drag_stopped()),
        dragging: responses.iter().any(Response::dragged),
    }
}

/// The Clip pitch and Clip speed buttons of the title bar of `clip`, at `at` by track and index,
/// each while the clip's pitch or speed is changed, showing it, such as +12 or 200%; added from
/// the right. A click opens the Pitch and Speed dialog, and Ctrl and a click resets the change.
pub fn change_buttons(ui: &mut Ui, clip: &Clip, at: [usize; 2]) -> Vec<Request> {
    let stretch = clip.stretch;
    let speed = (stretch.speed != 100.0).then(|| {
        let shown = format!("{}%", stretch.speed);
        change_button(ui, (&t("Clip speed"), &shown), at, ("speed", 100.0))
    });
    let pitch = (stretch.pitch != 0.0).then(|| {
        let shown = signed(stretch.pitch);
        let name = t("Clip pitch");
        let reset = change_button(ui, (&name, &shown), at, ("semitones", 0.0));
        reset.map(|(command, args)| (command, with_member(args, ("cents", 0.0))))
    });
    speed.into_iter().chain(pitch).flatten().collect()
}

/// A change of pitch with its sign, such as +3 or -0.5.
fn signed(pitch: f64) -> String {
    match pitch > 0.0 {
        true => format!("+{pitch}"),
        false => format!("{pitch}"),
    }
}

/// `args` with the member `key` set to `value`.
fn with_member(mut args: Json, (key, value): (&str, f64)) -> Json {
    set(&mut args, key, Number(value));
    args
}

/// The button named `name` showing `shown` in the title bar of the clip at `at`; what a click
/// asks for: the dialog, or with Ctrl the clip with the setting `reset` back to its default.
fn change_button(
    ui: &mut Ui,
    (name, shown): (&str, &str),
    [track, clip]: [usize; 2],
    reset: (&str, f64),
) -> Option<Request> {
    let response = ui::button(ui, shown);
    ui.ctx().accesskit_node_builder(response.id, |node| {
        node.set_label(name);
        node.set_description(shown);
    });
    if !response.clicked() {
        return None;
    }
    let args = Json::object([
        ("track", Number(track as f64)),
        ("clip", Number(clip as f64)),
    ]);
    match ui.input(|input| input.modifiers.command) {
        true => Some(("clip.pitch-speed", with_member(args, reset))),
        false => Some((PITCH_SPEED_DIALOG, args)),
    }
}
