//! The Track menu's Multi-view, Waveform, Spectrogram and Spectrogram Settings items, and the
//! Spectrogram Settings dialog.

use crate::model::project::Track;
use crate::model::session::Request;
use crate::model::spectrogram::{SETTINGS, TrackView};
use crate::shared::json::{Json, set};
use crate::shared::{field_controls::field_control, text::translate, value_dialog::value_dialog};
use eframe::egui::{Context, Id, Ui};
use openware_native::{text::t, ui};

/// The views the Track menu offers as a set of choices, by name.
const VIEWS: [(&str, TrackView); 2] = [
    ("Waveform", TrackView::Waveform),
    ("Spectrogram", TrackView::Spectrogram),
];

/// Where the Spectrogram Settings dialog keeps the settings typed so far while it is open, with
/// the index of its track.
fn dialog_id() -> Id {
    Id::unique("Spectrogram Settings")
}

/// The title of the Spectrogram Settings dialog, which the Track menu item that opens it shows too.
fn title() -> String {
    t("Spectrogram Settings")
}

/// The arguments naming the track at `index`.
fn track_args(index: usize) -> Json {
    Json::object([("track", Json::Number(index as f64))])
}

/// The Track menu's view items of the audio track `track` at `index`: Multi-view, a checkbox,
/// Waveform and Spectrogram, a set of choices, and Spectrogram Settings, which opens its dialog.
/// Then the command the item chosen asks for.
pub fn view_items(ui: &mut Ui, track: &Track, index: usize) -> Option<Request> {
    let multi = track.view == TrackView::Multi;
    let mut chosen = None;
    if ui::check_item(ui, &t("Multi-view"), multi, None).clicked() {
        chosen = Some(("track.multi-view", track_args(index)));
    }
    for (name, view) in VIEWS {
        if ui::radio_item(ui, &translate(name), track.view == view).clicked() {
            let mut args = track_args(index);
            set(&mut args, "view", view.name().into());
            chosen = Some(("track.view", args));
        }
    }
    if ui::menu_item(ui, &title(), None).clicked() {
        let mut settings = track.spectrogram.clone();
        set(&mut settings, "track", Json::Number(index as f64));
        ui.data_mut(|data| data.insert_temp(dialog_id(), settings));
    }
    chosen
}

/// Whether the Spectrogram Settings dialog is open.
pub fn editing_settings(context: &Context) -> bool {
    context.data(|data| data.get_temp::<Json>(dialog_id()).is_some())
}

/// The Spectrogram Settings dialog while it is open: a row per setting, then Cancel and OK; the
/// command OK asks for, which gives the track the settings.
pub fn settings_dialog(ui: &Ui) -> Option<Request> {
    let kept = value_dialog(ui, (dialog_id(), &title()), settings_rows)?;
    Some(("track.spectrogram-settings", kept))
}

/// The rows of the settings, which put what is typed or chosen into `values`; Enter keeps
/// nothing on its own.
fn settings_rows(ui: &mut Ui, values: &mut Json) -> bool {
    ui::form(ui, &title(), |form| {
        for field in &SETTINGS {
            let label = translate(field.label);
            form.row(&label, |ui| {
                if let Some(value) = field_control(ui, field, values) {
                    set(values, field.arg, value);
                }
            });
        }
    });
    false
}
