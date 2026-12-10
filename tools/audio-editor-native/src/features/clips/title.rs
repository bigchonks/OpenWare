//! A clip's title bar controls, its Clip menu, editing its name, and selecting it by a double-click.

use crate::model::clip::PITCH_SPEED_DIALOG;
use crate::model::project::{Clip, Project};
use crate::model::session::Request;
use crate::shared::json::Json;
use crate::shared::keys::{ctrl, ctrl_shift};
use crate::shared::text::translate;
use eframe::egui::UiBuilder;
use eframe::egui::{Align, Context, Id, Key, KeyboardShortcut, Layout, Rect, Response, Ui};
use openware_native::text::t;
use openware_native::{icons, ui};

/// The size of the title bar's Clip menu button, a small control's height.
const MENU_BUTTON_SIZE: &str = "control-height-small";

/// The clip whose name is being edited in its title bar, by track and index, and the text typed.
#[derive(Clone)]
struct Renaming {
    clip: [usize; 2],
    text: String,
}

fn renaming_id() -> Id {
    Id::unique("clip name")
}

fn buttons_id(clip: [usize; 2]) -> Id {
    Id::unique(("clip title buttons", clip))
}

/// Where the buttons of the title bar of the clip `clip` names begin, as it was last drawn: a
/// drag of the title bar leaves them to be clicked.
pub(super) fn buttons_left(context: &Context, clip: [usize; 2]) -> Option<f32> {
    context.data(|data| data.get_temp(buttons_id(clip)))
}

/// What a Clip menu item asks for.
enum Choice {
    /// Selects the clip, then runs the command on the selection.
    OnClip(&'static str),
    /// Runs the command with the clip named.
    Named(&'static str),
    /// Runs the command on the selection.
    Plain(&'static str),
    Rename,
}

/// The Clip menu's items, with their shortcuts. Pitch and Speed opens the clip's dialog.
const CLIP_MENU: [(&str, Option<KeyboardShortcut>, Choice); 7] = [
    ("Cut", ctrl(Key::X), Choice::OnClip("edit.cut")),
    ("Copy", ctrl(Key::C), Choice::OnClip("edit.copy")),
    ("Paste", ctrl(Key::V), Choice::Plain("edit.paste")),
    ("Split Clip", ctrl(Key::I), Choice::Named("clip.split")),
    ("Join Clips", ctrl(Key::J), Choice::Plain("clip.join")),
    ("Rename Clip", ctrl(Key::F2), Choice::Rename),
    (
        "Pitch and Speed",
        ctrl_shift(Key::P),
        Choice::Named(PITCH_SPEED_DIALOG),
    ),
];

fn index(index: usize) -> Json {
    Json::Number(index as f64)
}

/// The arguments that name a clip by its track and its index on the track.
fn clip_args([track, clip]: [usize; 2]) -> Json {
    Json::object([("track", index(track)), ("clip", index(clip))])
}

/// Opens the name of the clip `clip` names, called `name`, for typing in its title bar.
fn open_name(context: &Context, clip: [usize; 2], name: &str) {
    let text = name.to_string();
    context.data_mut(|data| data.insert_temp(renaming_id(), Renaming { clip, text }));
}

/// Takes the request of Rename Clip, chosen from the Edit menu or by Ctrl+F2, out of `requests`,
/// and opens the name of the first clip the selection is in for typing.
pub fn begin_rename(context: &Context, project: &Project, requests: &mut Vec<Request>) {
    let asked = |(command, args): &Request| *command == "clip.rename" && args.get("name").is_none();
    if !requests.iter().any(asked) {
        return;
    }
    requests.retain(|request| !asked(request));
    if let Some(&(track, at)) = project.selected_clips().first() {
        open_name(context, [track, at], &project.tracks[track].clips[at].name);
    }
}

/// The controls in the title bar `title` of the clip `clip` names, called `name`: the Clip menu
/// button at its right, the buttons `more` adds beside it from the right and, while its name is
/// being edited, the Clip name textbox, which Enter keeps and Escape cancels; then the commands
/// they ask for.
pub fn title_bar(
    ui: &mut Ui,
    (title, name): (Rect, &str),
    clip: [usize; 2],
    more: impl FnOnce(&mut Ui) -> Vec<Request>,
) -> Vec<Request> {
    let row = UiBuilder::new()
        .max_rect(title)
        .layout(Layout::right_to_left(Align::Center));
    let mut bar = ui.new_child(row);
    bar.set_clip_rect(title.intersect(ui.clip_rect()));
    let mut chosen = None;
    let mut requests = Vec::new();
    let mut buttons_left = title.right();
    // A clip too narrow for its title bar's buttons shows only its name.
    if title.width() > ui::size(MENU_BUTTON_SIZE) * 2.0 {
        ui::icon_menu(&mut bar, icons::CHEVRON_DOWN, &t("Clip menu"), |ui| {
            chosen = clip_menu_item(ui);
        });
        requests.extend(more(&mut bar));
        buttons_left = bar.min_rect().left();
    }
    ui.data_mut(|data| data.insert_temp(buttons_id(clip), buttons_left));
    requests.extend(chosen_requests(ui.ctx(), chosen, name, clip));
    requests.extend(name_field(&mut bar, clip));
    requests
}

/// The Clip name textbox of the clip `clip` names while its name is being edited, taking the
/// keyboard focus; the rename Enter asks for once it leaves the field.
fn name_field(ui: &mut Ui, clip: [usize; 2]) -> Option<Request> {
    let renaming = ui.data(|data| data.get_temp::<Renaming>(renaming_id()));
    let mut renaming = renaming.filter(|renaming| renaming.clip == clip)?;
    let width = ui.available_width();
    let field_name = t("Clip name");
    let response = ui::TextField::new(&field_name, &mut renaming.text)
        .width(width)
        .show(ui);
    let (enter, escape) = ui.input(|input| {
        (
            input.key_pressed(Key::Enter),
            input.key_pressed(Key::Escape),
        )
    });
    if !response.lost_focus() {
        response.request_focus();
        let text = renaming.text.clone();
        ui.data_mut(|data| data.insert_temp(renaming_id(), Renaming { clip, text }));
        return None;
    }
    ui.data_mut(|data| data.remove::<Renaming>(renaming_id()));
    let name = ("name", Json::String(renaming.text));
    let args = Json::object([("track", index(clip[0])), ("clip", index(clip[1])), name]);
    (enter && !escape).then_some(("clip.rename", args))
}

/// The Clip menu's items; what the item chosen asks for.
fn clip_menu_item(ui: &mut Ui) -> Option<&'static Choice> {
    let mut chosen = None;
    for (name, keys, choice) in &CLIP_MENU {
        if ui::menu_item(ui, &translate(name), keys.as_ref()).clicked() {
            chosen = Some(choice);
        }
    }
    chosen
}

/// The Clip menu's items as a right-click on the audio of the clip `clip` names, called `name`,
/// shows them; then the commands the item chosen asks for. While `selected`, the click being
/// inside the selection, Cut and Copy take the selection and not the whole clip.
pub fn clip_items(ui: &mut Ui, (name, clip): (&str, [usize; 2]), selected: bool) -> Vec<Request> {
    match clip_menu_item(ui) {
        Some(Choice::OnClip(command)) if selected => vec![(command, Json::Null)],
        chosen => chosen_requests(ui.ctx(), chosen, name, clip),
    }
}

/// Paste alone, as a right-click on a track's audio outside every clip shows it.
pub fn paste_item(ui: &mut Ui) -> Option<Request> {
    let (name, keys, _) = &CLIP_MENU[2];
    let clicked = ui::menu_item(ui, &translate(name), keys.as_ref()).clicked();
    clicked.then_some(("edit.paste", Json::Null))
}

/// The commands the Clip menu item `chosen` asks for on the clip `clip` names, called `name`.
fn chosen_requests(
    context: &Context,
    chosen: Option<&Choice>,
    name: &str,
    clip: [usize; 2],
) -> Vec<Request> {
    match chosen {
        Some(Choice::OnClip(command)) => {
            vec![("select.clip", clip_args(clip)), (command, Json::Null)]
        }
        Some(Choice::Named(command)) => vec![(command, clip_args(clip))],
        Some(Choice::Plain(command)) => vec![(command, Json::Null)],
        Some(Choice::Rename) => {
            open_name(context, clip, name);
            Vec::new()
        }
        None => Vec::new(),
    }
}

/// Selects the clip a double-click lands inside, given the rect and pointer response of each
/// track's audio, top first.
pub fn double_click(lanes: &[(Rect, Response)], project: &Project) -> Option<Request> {
    let track = lanes
        .iter()
        .position(|(_, response)| response.double_clicked())?;
    let (rect, response) = &lanes[track];
    let x = response.interact_pointer_pos()?.x - rect.left();
    let time = project.view.time(f64::from(x));
    let rate = project.tracks.get(track)?.rate();
    let inside = |clip: &Clip| clip.start <= time && time < clip.end(rate);
    let at = project.tracks[track].clips.iter().position(inside)?;
    Some(("select.clip", clip_args([track, at])))
}
