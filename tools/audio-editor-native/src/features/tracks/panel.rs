//! A track's Delete track and Track menu buttons, dragging a track by its name, and the menu of
//! the empty area below the tracks.

use super::{dialogs::start_naming, format_menu::format_items, track_args};
use crate::model::project::{Project, Track};
use crate::model::session::Request;
use crate::shared::json::Json;
use crate::shared::text::translate;
use eframe::egui::{Context, CursorIcon, Id, Popup, Rect, Response, Sense, Ui, vec2};
use openware_native::text::t;
use openware_native::{icons, ui};

/// Menu items, each with the command it runs, or None for one that opens something instead.
type Items = [(&'static str, Option<&'static str>)];

/// The items another feature adds to an audio track's Track menu, such as its views, which give
/// the command the item chosen asks for.
pub type MoreItems<'a> = &'a mut dyn FnMut(&mut Ui) -> Option<Request>;

/// The Track menu: Rename Track opens Set Track Name, and the others run their command on the
/// track.
pub(super) const TRACK_MENU: [(&str, Option<&str>); 5] = [
    ("Rename Track", None),
    ("Move Track Up", Some("track.move-up")),
    ("Move Track Down", Some("track.move-down")),
    ("Move Track to Top", Some("track.move-top")),
    ("Move Track to Bottom", Some("track.move-bottom")),
];

/// The menu of the empty area below the tracks: Export Audio opens the Export Audio dialog.
const EMPTY_AREA: [(&str, Option<&str>); 5] = [
    ("Add Mono Track", Some("tracks.add-mono")),
    ("Add Stereo Track", Some("tracks.add-stereo")),
    ("Add Label Track", Some("tracks.add-label")),
    ("Export Audio", None),
    ("Select All", Some("select.all")),
];

fn opening_id() -> Id {
    Id::unique("open Track menu")
}

/// The track whose Track menu, opened by track.menu, gives its first item the keyboard focus.
fn focus_id() -> Id {
    Id::unique("focus Track menu")
}

/// Opens the Track menu of the focused track at the next frame, with its first item focused,
/// when one of `requests` ran track.menu.
pub fn open_menu(context: &Context, requests: &[Request], project: &Project) {
    let asked = requests.iter().any(|(command, _)| *command == "track.menu");
    if let Some(track) = project.focused().filter(|_| asked) {
        context.data_mut(|data| data.insert_temp(opening_id(), track));
        context.request_repaint();
    }
}

/// What a right-click anywhere on the control panel `panel` of the track at `index` does, which
/// opens its Track menu. It comes before the panel's controls, so that they lie over it.
pub fn panel_clicks(ui: &mut Ui, panel: Rect, index: usize) -> Response {
    let id = ui.scope_id().with(("track panel", index));
    ui.interact(panel, id, Sense::click())
}

/// The Delete track button of the track at `index`; the command it asks for when pressed.
pub fn delete_button(ui: &mut Ui, index: usize) -> Option<Request> {
    let clicked = ui::small_icon_button(ui, icons::X, &t("Delete track")).clicked();
    clicked.then(|| ("track.delete", track_args(index)))
}

/// The Track menu button of the track at `index` of `tracks`, whose menu a right-click on its
/// control panel, `clicks`, opens too, with an audio track's `more` items and format items as
/// well; then the commands its items ask for. Rename Track opens Set Track Name instead.
pub fn track_menu(
    ui: &mut Ui,
    clicks: &Response,
    (tracks, index): (&[Track], usize),
    more: MoreItems,
) -> Vec<Request> {
    let focus_first = take_flag(ui, focus_id(), index);
    let mut chosen = None;
    let button = ui::icon_menu(ui, icons::CHEVRON_DOWN, &t("Track menu"), |ui| {
        chosen = Some(track_menu_items(ui, (tracks, index), focus_first, more));
    });
    if take_flag(ui, opening_id(), index) {
        Popup::open_id(ui.ctx(), Popup::default_response_id(&button));
        ui.data_mut(|data| data.insert_temp(focus_id(), index));
        ui.ctx().request_repaint();
    }
    let context =
        Popup::context_menu(clicks).show(|ui| track_menu_items(ui, (tracks, index), false, more));
    let (item, format) = chosen
        .or(context.map(|shown| shown.inner))
        .unwrap_or_default();
    let mut requests = Vec::from_iter(format);
    match item {
        Some(Some(command)) => requests.push((command, track_args(index))),
        Some(None) => start_naming(ui, index, &tracks[index].name),
        None => {}
    }
    requests
}

/// The Track menu's items of the track at `index` of `tracks`, the first taking the keyboard
/// focus when `focus_first`, then a note track's `more` items, or an audio track's and the format
/// items; what the item chosen runs, and the command a more or format item asks for.
fn track_menu_items(
    ui: &mut Ui,
    (tracks, index): (&[Track], usize),
    focus_first: bool,
    more: MoreItems,
) -> (Option<Option<&'static str>>, Option<Request>) {
    let chosen = menu_items(ui, &TRACK_MENU, focus_first);
    if tracks[index].labels.is_some() {
        return (chosen, None);
    }
    ui.separator();
    if tracks[index].notes.is_some() {
        return (chosen, more(ui));
    }
    let added = tracks[index].holds_audio().then(|| more_items(ui, more));
    (chosen, added.flatten().or(format_items(ui, tracks, index)))
}

/// The `more` items of an audio track's Track menu, then a separator; the command the item
/// chosen asks for.
fn more_items(ui: &mut Ui, more: MoreItems) -> Option<Request> {
    let added = more(ui);
    ui.separator();
    added
}

/// Whether the flag `id` held the track at `index`, clearing it then.
fn take_flag(ui: &Ui, id: Id, index: usize) -> bool {
    let held = ui.data(|data| data.get_temp::<usize>(id)) == Some(index);
    if held {
        ui.data_mut(|data| data.remove::<usize>(id));
    }
    held
}

/// Menu items of `items`, the first taking the keyboard focus when `focus_first`; then what the
/// item chosen runs, if one was.
fn menu_items(ui: &mut Ui, items: &Items, focus_first: bool) -> Option<Option<&'static str>> {
    let mut chosen = None;
    for (at, (name, command)) in items.iter().enumerate() {
        let item = ui::menu_item(ui, &translate(name), None);
        if focus_first && at == 0 {
            item.request_focus();
        }
        if item.clicked() {
            chosen = Some(*command);
        }
    }
    chosen
}

/// The move of a track whose name button, among `names` top first, is dropped after a drag onto
/// the place of the track whose group, among `rows`, lies under the pointer.
pub fn drag_track(ui: &Ui, names: &[Response], rows: &[Rect]) -> Option<Request> {
    if names.iter().any(Response::dragged) {
        ui.ctx().set_cursor_icon(CursorIcon::Grabbing);
    }
    let track = names.iter().position(Response::drag_stopped)?;
    let y = ui.input(|input| input.pointer.latest_pos())?.y;
    let last = rows.len().saturating_sub(1);
    let to = rows.iter().position(|row| y < row.bottom()).unwrap_or(last);
    let args = [("track", track), ("to", to)].map(|(key, at)| (key, Json::Number(at as f64)));
    (to != track).then(|| ("track.move", Json::object(args)))
}

/// The empty area below the tracks, the rest of `ui`, whose right-click opens a menu of Add Mono
/// Track, Add Stereo Track, Add Label Track, Export Audio and Select All; then the command of the item chosen, or
/// None for Export Audio, which opens its dialog.
pub fn empty_area(ui: &mut Ui) -> Option<Option<&'static str>> {
    let size = vec2(ui.available_width(), ui.available_height().max(40.0));
    let area = ui.allocate_response(size, Sense::click());
    Popup::context_menu(&area)
        .show(|ui| menu_items(ui, &EMPTY_AREA, false))?
        .inner
}
