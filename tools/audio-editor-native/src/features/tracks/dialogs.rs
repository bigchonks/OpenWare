//! The dialogs that ask for one value: Set Track Name, from the Track menu's Rename Track, Gain,
//! from Change Gain on Focused Track (Shift+G), Set Rate, from the Track menu's Rate > Other, and
//! Resample, from the Tracks menu.

use crate::model::{project::Project, session::Request};
use crate::shared::value_dialog::{entered, value_dialog};
use crate::shared::{json::Json, resample::RATES};
use eframe::egui::{Context, Id, Key, Modifiers, Ui};
use openware_native::text::t;
use openware_native::ui;

/// The track Set Track Name renames, by index, and the name typed.
#[derive(Clone)]
struct Naming {
    track: usize,
    text: String,
}

/// The track Change Gain sets, by index, and the gain typed in dB.
#[derive(Clone, Copy)]
struct Gain {
    track: usize,
    value: f64,
}

/// The track Set Rate gives a rate, by index, and the rate typed in Hz.
#[derive(Clone, Copy)]
struct SetRate {
    track: usize,
    value: u32,
}

fn naming_id() -> Id {
    Id::unique("Set Track Name")
}

fn gain_id() -> Id {
    Id::unique("Change Gain")
}

fn set_rate_id() -> Id {
    Id::unique("Set Rate")
}

fn resample_id() -> Id {
    Id::unique("Resample")
}

/// Adjust Volume: kind (0 Playback, 1 Recording) and volume in %.
fn volume_id() -> Id {
    Id::unique("Adjust Volume")
}

/// Whether the Set Track Name, Gain, Set Rate or Resample dialog is open.
pub fn track_dialog_open(context: &Context) -> bool {
    context.data(|data| {
        data.get_temp::<Naming>(naming_id()).is_some()
            || data.get_temp::<Gain>(gain_id()).is_some()
            || data.get_temp::<SetRate>(set_rate_id()).is_some()
            || data.get_temp::<u32>(resample_id()).is_some()
            || data.get_temp::<(usize, f64)>(volume_id()).is_some()
    })
}

/// Opens the Set Track Name dialog for the track at `track`, now called `name`.
pub(super) fn start_naming(ui: &Ui, track: usize, name: &str) {
    let naming = Naming {
        track,
        text: name.to_string(),
    };
    ui.data_mut(|data| data.insert_temp(naming_id(), naming));
}

/// The Set Track Name dialog while it is open, with its Track name textbox, OK and Cancel; then
/// track.rename once Enter or OK keeps the name typed.
pub fn name_dialog(ui: &Ui) -> Option<Request> {
    let title = t("Set Track Name");
    let naming = value_dialog(ui, (naming_id(), &title), |ui, naming: &mut Naming| {
        let name = t("Track name");
        let field = ui::form(ui, &title, |form| form.text(&name, &mut naming.text));
        entered(ui, &field)
    })?;
    let name = Json::String(naming.text);
    Some(("track.rename", track_value(naming.track, ("name", name))))
}

/// The Gain dialog while it is open, with its Gain (dB) spinbutton, OK and Cancel; Shift+G opens
/// it for the focused track while `keys` says the main window's shortcuts work. Then track.gain
/// once Enter or OK keeps the gain typed.
pub fn gain_dialog(ui: &Ui, keys: bool, project: &Project) -> Option<Request> {
    let shift_g = |ui: &Ui| ui.input_mut(|input| input.consume_key(Modifiers::SHIFT, Key::G));
    let focused = project.focused();
    if let Some(track) = focused.filter(|_| keys && !ui.ctx().text_edit_focused() && shift_g(ui)) {
        let value = project.tracks[track].mix.gain;
        ui.data_mut(|data| data.insert_temp(gain_id(), Gain { track, value }));
    }
    let title = t("Gain");
    let gain = value_dialog(ui, (gain_id(), &title), |ui, gain: &mut Gain| {
        let name = t("Gain (dB)");
        let spin = ui::Number::new(&name, &mut gain.value, -36.0..=36.0).step(0.1);
        let field = ui::form(ui, &title, |form| form.number(spin));
        entered(ui, &field)
    })?;
    let value = Json::Number(gain.value);
    Some(("track.gain", track_value(gain.track, ("gain", value))))
}

/// Opens the Set Rate dialog for the track at `track`, now at `rate` Hz.
pub(super) fn start_set_rate(ui: &Ui, track: usize, rate: u32) {
    let rate = SetRate { track, value: rate };
    ui.data_mut(|data| data.insert_temp(set_rate_id(), rate));
}

/// Opens the Resample dialog at the rate `rate`.
pub fn start_resample(ui: &Ui, rate: u32) {
    ui.data_mut(|data| data.insert_temp(resample_id(), rate));
}

/// The Set Rate dialog while it is open, with its New sample rate (Hz) spinbutton, OK and Cancel;
/// then track.rate once Enter or OK keeps the rate typed. Then the Resample dialog likewise, with
/// its New sample rate (Hz) combobox of rates, and tracks.resample once OK keeps the rate chosen.
pub fn rate_dialogs(ui: &Ui) -> Option<Request> {
    let name = t("New sample rate (Hz)");
    let set_title = t("Set Rate");
    let set = value_dialog(ui, (set_rate_id(), &set_title), |ui, rate: &mut SetRate| {
        let mut value = f64::from(rate.value);
        let spin = ui::Number::new(&name, &mut value, 1.0..=768_000.0);
        let field = ui::form(ui, &set_title, |form| form.number(spin));
        rate.value = value as u32;
        entered(ui, &field)
    });
    let set = set.map(|rate| {
        let value = ("rate", Json::Number(rate.value.into()));
        ("track.rate", track_value(rate.track, value))
    });
    let resample_title = t("Resample");
    let resample = value_dialog(
        ui,
        (resample_id(), &resample_title),
        |ui, rate: &mut u32| {
            let names = RATES.map(|rate| rate.to_string());
            let names = names.each_ref().map(String::as_str);
            let at = RATES.iter().position(|known| known == rate);
            let picked = ui::form(ui, &resample_title, |form| {
                form.dropdown(&name, &names, at.unwrap_or_default())
            });
            *rate = picked.map_or(*rate, |picked| RATES[picked]);
            false
        },
    );
    let rate = |rate: u32| Json::object([("rate", Json::Number(rate.into()))]);
    set.or(resample.map(|value| ("tracks.resample", rate(value))))
}

/// Opens Adjust Playback (`kind` 0) or Recording (1) Volume at `volume` (share of 1).
pub fn start_volume(ui: &Ui, kind: usize, volume: f32) {
    let percent = (f64::from(volume) * 100.0).round();
    ui.data_mut(|data| data.insert_temp(volume_id(), (kind, percent)));
}

/// Extra > Mixer's Adjust Playback/Recording Volume dialog; meter.volume once kept.
pub(super) fn volume_dialog(ui: &Ui) -> Option<Request> {
    let (kind, _) = ui.data(|data| data.get_temp::<(usize, f64)>(volume_id()))?;
    let (title, name, key) = volume_texts(kind);
    let (_, percent) =
        value_dialog::<(usize, f64)>(ui, (volume_id(), &title), |ui, (_, percent)| {
            let spin = ui::Number::new(&name, percent, 0.0..=100.0);
            let field = ui::form(ui, &title, |form| form.number(spin));
            entered(ui, &field)
        })?;
    let volume = Json::Number(percent / 100.0);
    let args = Json::object([(key, volume)]);
    Some(("meter.volume", args))
}

/// The title and spinbutton name of Adjust Playback (`kind` 0) or Recording (1) Volume, and the
/// argument of meter.volume it sets.
fn volume_texts(kind: usize) -> (String, String, &'static str) {
    match kind {
        0 => (
            t("Adjust Playback Volume"),
            t("Playback volume (%)"),
            "playback",
        ),
        _ => (
            t("Adjust Recording Volume"),
            t("Recording volume (%)"),
            "recording",
        ),
    }
}

/// The arguments of a command on the track at `track` with the value `member` names.
fn track_value(track: usize, member: (&str, Json)) -> Json {
    Json::object([("track", Json::Number(track as f64)), member])
}
