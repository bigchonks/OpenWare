//! Playback and Recording Meter toolbars and commands (audio.meters).

use crate::model::{devices::Devices, meters::level, project::Project, session::Request};
use crate::shared::json::{Json, switched};
use eframe::egui::{Rect, Sense, Stroke, Ui, accesskit::Role, pos2, vec2};
use openware_native::text::t;
use openware_native::ui;

/// The colour of a meter's empty trough, and of its clip light while the level has not clipped.
const TROUGH: &str = "surface-sunken";

/// The colour of a meter's level bars.
const LEVEL_BAR: &str = "accent";

/// The colour of the line that marks a meter's held peak.
const HELD_PEAK: &str = "text";

/// The colour of a meter's clip light once the level has clipped.
const CLIPPED: &str = "danger";

/// Clears the Playback meter's clip indicator.
pub(super) fn reset_clip(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.transport.meters.clipped = false;
    Ok(Json::Null)
}

/// Starts or stops monitoring the recording device.
pub(super) fn monitor(project: &mut Project, args: &Json) -> Result<Json, String> {
    let meters = &mut project.transport.meters;
    let on = switched(args, meters.monitoring.is_some());
    meters.monitoring = on.then_some(meters.monitoring.unwrap_or_default());
    Ok(Json::Null)
}

/// Sets the Playback or Recording volume, 0 to 1, as their sliders do.
pub(super) fn volume(project: &mut Project, args: &Json) -> Result<Json, String> {
    let volumes = &mut project.transport.meters.volumes;
    for (volume, name) in volumes.iter_mut().zip(["playback", "recording"]) {
        if let Some(value) = args.get(name).and_then(Json::as_f64) {
            *volume = value.clamp(0.0, 1.0) as f32;
        }
    }
    Ok(Json::Null)
}

/// The Playback Meter toolbar; the command it asks for.
pub fn playback_meter(ui: &mut Ui, project: &Project) -> Option<Request> {
    let (meters, peaks) = (project.transport.meters, project.played_peaks());
    let floor = project.meter_floor();
    let clicked = meter(ui, (&t("Playback meter"), &peaks), meters.clipped, floor);
    let moved = volume_slider(ui, ("playback", &t("Playback volume")), meters.volumes[0]);
    clicked
        .then_some(("meter.reset-clip", Json::Null))
        .or(moved)
}

/// The Recording Meter toolbar; the command it asks for.
pub fn recording_meter(ui: &mut Ui, project: &Project, devices: &Devices) -> Option<Request> {
    let meters = project.transport.meters;
    if meters.monitoring.is_some() {
        ui.ctx().request_repaint();
    }
    let peaks = project.input_peaks(devices);
    let clicked = meter(
        ui,
        (&t("Recording meter"), &peaks),
        false,
        project.meter_floor(),
    );
    let moved = volume_slider(ui, ("recording", &t("Recording volume")), meters.volumes[1]);
    clicked.then_some(("meter.monitor", Json::Null)).or(moved)
}

/// Status `name`: `peaks` from `floor` to 0 dB, held peaks and clipping; whether clicked.
fn meter(ui: &mut Ui, (name, peaks): (&str, &[f32]), clipped: bool, floor: f64) -> bool {
    let text = reading(peaks, floor);
    let (rect, response) = ui.allocate_exact_size(vec2(150.0, 18.0), Sense::click());
    ui.ctx().accesskit_node_builder(response.id, |node| {
        node.set_role(Role::Status);
        node.set_label(name);
        node.set_description(text.as_str());
    });
    let held = ui.data_mut(|data| {
        let held: &mut Vec<f32> = data.get_temp_mut_or_default(response.id);
        held.resize(peaks.len(), 0.0);
        held.iter_mut().zip(peaks).for_each(|(h, p)| *h = h.max(*p));
        held.clone()
    });
    let painter = ui.painter();
    let (trough, accent) = (ui::color(ui, TROUGH), ui::color(ui, LEVEL_BAR));
    let bars = rect.with_max_x(rect.right() - 10.0);
    painter.rect_filled(bars, 0.0, trough);
    let height = bars.height() / peaks.len().max(1) as f32;
    let reach = |peak: f32| bars.width() * (1.0 - level(peak, floor) / floor).min(1.0) as f32;
    let stroke = Stroke::new(1.0, ui::color(ui, HELD_PEAK));
    for (index, (peak, held)) in peaks.iter().zip(held).enumerate() {
        let top = bars.top() + height * index as f32;
        let bar = Rect::from_min_size(pos2(bars.left(), top), vec2(reach(*peak), height - 1.0));
        painter.rect_filled(bar, 0.0, accent);
        painter.vline(bars.left() + reach(held), top..=bar.bottom(), stroke);
    }
    let light = [trough, ui::color(ui, CLIPPED)][usize::from(clipped)];
    painter.rect_filled(rect.with_min_x(rect.right() - 8.0), 0.0, light);
    response.on_hover_text(text).clicked()
}

/// What a meter reads, such as Left -6.0 dB, Right -6.0 dB, no lower than `floor` dB.
fn reading(peaks: &[f32], floor: f64) -> String {
    let sides = match peaks.len() {
        0 => return t("No level"),
        1 => vec![t("Mono")],
        _ => vec![t("Left"), t("Right")],
    };
    let side = |(side, peak): (&String, &f32)| format!("{side} {:.1} dB", level(*peak, floor));
    let sides: Vec<_> = sides.iter().zip(peaks).map(side).collect();
    sides.join(", ")
}

/// The volume slider named `name` in %, whose move asks meter.volume to set its `kind`, playback or
/// recording; the command its move asks for.
fn volume_slider(ui: &mut Ui, (kind, name): (&str, &str), volume: f32) -> Option<Request> {
    let mut percent = (f64::from(volume) * 100.0).round();
    let response = ui::Slider::new(name, &mut percent, 0.0..=100.0)
        .step(1.0)
        .show(ui);
    let reading = format!("{percent:.0} %");
    ui.ctx()
        .accesskit_node_builder(response.id, |node| node.set_value(reading.as_str()));
    let volume = Json::object([(kind, Json::Number(percent / 100.0))]);
    response
        .on_hover_text(format!("{name}: {reading}"))
        .changed()
        .then_some(("meter.volume", volume))
}
