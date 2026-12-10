//! The Track menu's items for a track's channels, Wave Color, Format and Rate
//! (audio.track-format).

use super::channels::joinable;
use super::dialogs::start_set_rate;
use super::{format::WAVE_COLORS, track_args};
use crate::model::project::Track;
use crate::model::{sample_format::FORMATS, session::Request};
use crate::shared::text::translate;
use crate::shared::{json::Json, resample::RATES};
use eframe::egui::Ui;
use openware_native::text::{t, t_with};
use openware_native::ui;

/// The Track menu's items for a stereo track's channels, with their commands.
const STEREO_ITEMS: [(&str, &str); 3] = [
    ("Swap Stereo Channels", "track.swap-channels"),
    ("Split Stereo Track", "track.split-stereo"),
    ("Split Stereo to Mono", "track.split-stereo-to-mono"),
];

/// The Track menu's items for the channels, Wave Color, Format and Rate of the track at `index`
/// of `tracks`, each disabled while it does not apply; then the command of the item chosen.
/// Rate > Other opens the Set Rate dialog instead.
pub(super) fn format_items(ui: &mut Ui, tracks: &[Track], index: usize) -> Option<Request> {
    let track = &tracks[index];
    let join = ui.add_enabled_ui(joinable(tracks, index), |ui| {
        ui::menu_item(ui, &t("Make Stereo Track"), None).clicked()
    });
    let mut chosen = join.inner.then_some("track.make-stereo");
    ui.add_enabled_ui(track.channels == 2, |ui| {
        let clicked = STEREO_ITEMS
            .map(|(name, command)| (ui::menu_item(ui, &translate(name), None), command));
        let clicked = clicked.into_iter().find(|(item, _)| item.clicked());
        chosen = clicked.map(|(_, command)| command).or(chosen.take());
    });
    let chosen = chosen.map(|command| (command, track_args(index)));
    chosen.or(choices(ui, track, index))
}

/// The Wave Color, Format and Rate submenus of the track `track` at `index`, each a set of
/// menuitemradio with the track's own checked; then the command of the item chosen.
fn choices(ui: &mut Ui, track: &Track, index: usize) -> Option<Request> {
    let mut chosen = None;
    ui::submenu(ui, &t("Wave Color"), |ui| {
        let colors = (1..=WAVE_COLORS.len()).map(|number| (instrument_name(number), number));
        let picked = radios(ui, colors, |number| number == track.color + 1);
        chosen = picked.map(|number| {
            (
                "track.wave-color",
                ("instrument", Json::Number(number as f64)),
            )
        });
    });
    ui::submenu(ui, &t("Format"), |ui| {
        let formats = FORMATS.map(|format| (translate(format.name), format.id));
        let picked = radios(ui, formats, |id| id == track.format.id);
        chosen = picked
            .map(|id| ("track.format", ("format", id.into())))
            .or(chosen.take());
    });
    ui::submenu(ui, &t("Rate"), |ui| {
        let rates = RATES.map(|rate| (t_with("{rate} Hz", &[("rate", &rate)]), rate));
        let picked = radios(ui, rates, |rate| rate == track.rate);
        chosen = picked
            .map(|rate| ("track.rate", ("rate", Json::Number(rate.into()))))
            .or(chosen.take());
        if ui::radio_item(ui, &t("Other"), !RATES.contains(&track.rate)).clicked() {
            start_set_rate(ui, index, track.rate);
        }
    });
    let (command, member) = chosen?;
    let track = ("track", Json::Number(index as f64));
    Some((command, Json::object([track, member])))
}

/// The name of the Wave Color item of the instrument `number`, such as Instrument 1.
fn instrument_name(number: usize) -> String {
    t_with("Instrument {number}", &[("number", &number)])
}

/// A menuitemradio per option, each named with its name, checked on the one `checked` picks;
/// then the value of the one clicked.
fn radios<T: Copy>(
    ui: &mut Ui,
    options: impl IntoIterator<Item = (String, T)>,
    checked: impl Fn(T) -> bool,
) -> Option<T> {
    let items = options.into_iter().map(|(name, value)| {
        let clicked = ui::radio_item(ui, &name, checked(value)).clicked();
        clicked.then_some(value)
    });
    items.fold(None, |chosen, clicked| clicked.or(chosen))
}
