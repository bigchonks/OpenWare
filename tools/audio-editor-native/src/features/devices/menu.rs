//! The Audio Setup button and its menu of the host, the devices and the recording channels.

use crate::model::devices::{CHANNELS, Devices};
use crate::model::session::Request;
use crate::shared::json::Json::{self, Number};
use crate::shared::preferences_page::open_preferences;
use crate::shared::text::translate;
use eframe::egui::Ui;
use openware_native::text::t;
use openware_native::ui;

/// The last item, which opens Preferences on its Audio Settings page.
const AUDIO_SETTINGS: &str = "Audio Settings";

/// A menuitemradio: its name, whether it is chosen, and the command it runs.
type Choice<'a> = (&'a str, bool, Option<Request>);

/// The Audio Setup button of the toolbar row, which opens its menu; the command of the item
/// chosen.
pub fn audio_setup(ui: &mut Ui, devices: &Devices, playing: bool) -> Option<Request> {
    let mut chosen = None;
    ui::menu(ui, &t("Audio Setup"), |ui| {
        chosen = setup_menu(ui, devices, playing)
    });
    chosen
}

/// The Host, Playback Device, Recording Device and Recording Channels submenus, then Rescan Audio
/// Devices, disabled while `playing`, and Audio Settings, which opens Preferences on that page;
/// the command of the item chosen.
fn setup_menu(ui: &mut Ui, devices: &Devices, playing: bool) -> Option<Request> {
    let hosts = [(devices.host.as_str(), true, None)];
    let host = radio_menu(ui, &t("Host"), hosts.into_iter());
    let (found, mut chosen) = (&devices.found, None);
    let lists = [
        (&found.playback, &devices.playback, t("Playback Device")),
        (&found.recording, &devices.recording, t("Recording Device")),
    ];
    let commands = ["devices.playback-device", "devices.recording-device"];
    for ((listed, current, name), command) in lists.into_iter().zip(commands) {
        let options = listed.iter().map(|device| option(device, current, command));
        chosen = radio_menu(ui, &name, options).or(chosen);
    }
    chosen = channels_menu(ui, devices).or(chosen);
    ui.separator();
    let rescan = rescan_item(ui, playing);
    if ui::menu_item(ui, &translate(AUDIO_SETTINGS), None).clicked() {
        open_preferences(ui.ctx(), Some(AUDIO_SETTINGS));
    }
    rescan.or(chosen).or(host)
}

/// The Recording Channels submenu of menuitemradio, each named by its count of channels; the
/// command of the one chosen.
fn channels_menu(ui: &mut Ui, devices: &Devices) -> Option<Request> {
    let names = CHANNELS.map(|(name, _)| translate(name));
    let channels = names.iter().zip(CHANNELS).map(|(name, (_, count))| {
        let args = Json::object([("channels", Number(count as f64))]);
        let request = Some(("devices.recording-channels", args));
        (name.as_str(), devices.channels == count, request)
    });
    radio_menu(ui, &t("Recording Channels"), channels)
}

/// A device's item: its name, whether it is the `current` one, and `command` choosing it.
fn option<'a>(device: &'a str, current: &Option<String>, command: &'static str) -> Choice<'a> {
    let args = Json::object([("device", device.into())]);
    (
        device,
        current.as_deref() == Some(device),
        Some((command, args)),
    )
}

/// A submenu named `name` of menuitemradio, each with its name, whether it is chosen, and the
/// command it runs; the command of the one chosen.
fn radio_menu<'a>(
    ui: &mut Ui,
    name: &str,
    options: impl Iterator<Item = Choice<'a>>,
) -> Option<Request> {
    let mut chosen = None;
    ui::submenu(ui, name, |ui| {
        for (name, checked, request) in options {
            if ui::radio_item(ui, name, checked).clicked() {
                chosen = request;
            }
        }
    });
    chosen
}

/// Rescan Audio Devices, disabled while `playing`; its command when it is chosen.
pub fn rescan_item(ui: &mut Ui, playing: bool) -> Option<Request> {
    let item = ui.add_enabled_ui(!playing, |ui| {
        ui::menu_item(ui, &t("Rescan Audio Devices"), None)
    });
    let chosen = item.inner.clicked();
    chosen.then_some(("devices.rescan", Json::Null))
}
