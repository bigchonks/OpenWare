//! A spectrogram's vertical scale in Hz: its readings, the menu right-clicking it opens, and
//! zooming by clicking it or dragging over a band of it.

use crate::model::field::Kind;
use crate::model::project::Track;
use crate::model::session::Request;
use crate::model::spectrogram::needs_positive;
use crate::model::spectrogram::{FrequencyScale, MAX_FREQUENCY, MIN_FREQUENCY, SCALE};
use crate::shared::json::Json::{self, Number};
use crate::shared::part::{row_at, rows, sensing_region};
use crate::shared::text::translate;
use eframe::egui::{Align2, Popup, Rect, Response, Sense, TextStyle, Ui, pos2};
use openware_native::text::{t, t_with};
use openware_native::ui;

/// A zoom of the scale.
#[derive(Clone, Copy)]
enum Zoom {
    /// Shows this many times the band about its middle: less than 1 zooms in.
    By(f64),
    /// Shows every frequency the track holds.
    Fit,
    /// Goes back to the factory Min and Max Frequency.
    Reset,
}

/// The zooms of the scale menu, after its kinds.
const ZOOMS: [(&str, Zoom); 4] = [
    ("Zoom In", Zoom::By(0.5)),
    ("Zoom Out", Zoom::By(2.0)),
    ("Zoom to Fit", Zoom::Fit),
    ("Reset Zoom", Zoom::Reset),
];

/// How far the pointer has to move over the scale before it zooms to the band dragged over.
const LEAST_DRAG: f32 = 4.0;

/// The color of the band a drag over the scale goes across.
const BAND_COLOR: &str = "accent-subtle";
/// The color of the scale's readings.
const READING_COLOR: &str = "text-muted";
/// The gap between the scale's readings and its right.
const READING_GAP: &str = "space-1";

/// The vertical scale beside the spectrogram of the track `track` at `index` over `rect`, a row
/// per channel, named after the frequencies at its ends; then the command it asks for. A click
/// zooms in, Shift and a click zooms out, dragging zooms to the band dragged over, and a
/// right-click opens the scale menu.
pub fn frequency_scale(ui: &mut Ui, rect: Rect, track: &Track, index: usize) -> Option<Request> {
    let scale = FrequencyScale::of(track);
    let [bottom, top] = [scale.bottom, scale.top].map(reading);
    let name = t_with(
        "Vertical scale, {low} to {high} Hz",
        &[("low", &bottom), ("high", &top)],
    );
    let region = sensing_region(ui, rect, &name, Sense::click() | Sense::DRAG);
    paint_readings(&region, rect, track.channels, &scale);
    let response = region.response();
    let band = dragged_band(&response);
    if let Some((from, to)) = band.filter(|_| response.dragged()) {
        let veil = ui::color(ui, BAND_COLOR).gamma_multiply(0.5);
        let over = rect.with_min_y(from.min(to)).with_max_y(from.max(to));
        region.painter().rect_filled(over, 0.0, veil);
    }
    let zone = Zone {
        scale,
        nyquist: track.rate() / 2.0,
        index,
    };
    let menu = Popup::context_menu(&response).show(|ui| scale_menu(ui, &zone));
    let chosen = menu.and_then(|shown| shown.inner);
    chosen
        .or_else(|| band_zoom(&response, band, (rect, track.channels), &zone))
        .or_else(|| clicked_zoom(&response, &zone))
}

/// What the scale's zooms work from: the scale as it is, the highest frequency the track holds
/// and the track's index.
struct Zone {
    scale: FrequencyScale,
    nyquist: f64,
    index: usize,
}

impl Zone {
    /// The lowest frequency the scale can show.
    fn lowest(&self) -> f64 {
        f64::from(u8::from(needs_positive(self.scale.kind)))
    }

    /// The command that sets the scale's ends to `bottom` and `top` Hz.
    fn band(&self, (bottom, top): (f64, f64)) -> Request {
        let args = [
            ("track", Number(self.index as f64)),
            (MIN_FREQUENCY.arg, Number(bottom.round())),
            (MAX_FREQUENCY.arg, Number(top.round())),
        ];
        ("track.spectrogram-settings", Json::object(args))
    }

    /// The command of the zoom `zoom`.
    fn zoom(&self, zoom: Zoom) -> Request {
        let ends = match zoom {
            Zoom::Fit => (self.lowest(), self.nyquist),
            Zoom::Reset => (MIN_FREQUENCY.default, MAX_FREQUENCY.default),
            Zoom::By(factor) => {
                let zoomed = self.scale.zoomed(factor, (self.lowest(), self.nyquist));
                (zoomed.bottom, zoomed.top)
            }
        };
        self.band(ends)
    }
}

/// `frequency` as the scale reads it: in whole Hz.
fn reading(frequency: f64) -> String {
    format!("{frequency:.0}")
}

/// The scale's readings in each of its `channels` rows of `rect`: the frequency at the top, short,
/// then where the row has room for them, the frequency at the bottom and Hz between the two.
fn paint_readings(ui: &Ui, rect: Rect, channels: usize, scale: &FrequencyScale) {
    let painter = ui.painter().with_clip_rect(rect);
    let font = TextStyle::Small.resolve(ui.style());
    let colour = ui::color(ui, READING_COLOR);
    let x = rect.right() - ui::size(READING_GAP);
    let [bottom, top] = [scale.bottom, scale.top].map(short_reading);
    let unit = t("Hz");
    for row in rows(rect, channels) {
        let lines = row.height() / font.size;
        let marks = [
            (0.0, pos2(x, row.top()), Align2::RIGHT_TOP, top.as_str()),
            (
                2.5,
                pos2(x, row.bottom()),
                Align2::RIGHT_BOTTOM,
                bottom.as_str(),
            ),
            (
                4.5,
                pos2(x, row.center().y),
                Align2::RIGHT_CENTER,
                unit.as_str(),
            ),
        ];
        let fitting = marks.into_iter().filter(|(room, ..)| lines >= *room);
        for (_, at, align, text) in fitting {
            painter.text(at, align, text, font.clone(), colour);
        }
    }
}

/// `frequency` short enough for the scale's narrow column, such as 440 or 20k.
fn short_reading(frequency: f64) -> String {
    if frequency < 1000.0 {
        return reading(frequency);
    }
    let thousands = frequency / 1000.0;
    match thousands.fract() < 0.05 {
        true => format!("{thousands:.0}k"),
        false => format!("{thousands:.1}k"),
    }
}

/// The scale menu: its kinds, as a set of choices with the track's own chosen, then its zooms;
/// the command of the item chosen.
fn scale_menu(ui: &mut Ui, zone: &Zone) -> Option<Request> {
    let Kind::Choice(kinds) = SCALE.kind else {
        return None;
    };
    let mut chosen = None;
    for (name, kind) in kinds {
        if ui::radio_item(ui, &translate(name), zone.scale.kind == *kind).clicked() {
            let args = [
                ("track", Number(zone.index as f64)),
                (SCALE.arg, (*kind).into()),
            ];
            chosen = Some(("track.spectrogram-settings", Json::object(args)));
        }
    }
    ui.separator();
    for (name, zoom) in ZOOMS {
        if ui::menu_item(ui, &translate(name), None).clicked() {
            chosen = Some(zone.zoom(zoom));
        }
    }
    chosen
}

/// Where a drag over the scale started and where the pointer is now, from top to bottom, while
/// it lasts and as it ends. The start is kept as the drag starts, as the pointer's press origin
/// is gone once its button is up.
fn dragged_band(response: &Response) -> Option<(f32, f32)> {
    let id = response.id.with("band start");
    let context = &response.ctx;
    if response.drag_started() {
        let origin = context.input(|input| input.pointer.press_origin());
        let start = origin.map(|origin| origin.y);
        context.data_mut(|data| data.insert_temp(id, start));
    }
    if !(response.dragged() || response.drag_stopped()) {
        return None;
    }
    let start = context
        .data(|data| data.get_temp::<Option<f32>>(id))
        .flatten()?;
    let now = context.input(|input| input.pointer.latest_pos())?;
    Some((start, now.y))
}

/// The zoom to the band of frequencies a drag over the scale's `channels` rows of `rect` went
/// across, from `band`'s start to its end, once it ends.
fn band_zoom(
    response: &Response,
    band: Option<(f32, f32)>,
    (rect, channels): (Rect, usize),
    zone: &Zone,
) -> Option<Request> {
    let (start, end) = band.filter(|_| response.drag_stopped())?;
    if (end - start).abs() < LEAST_DRAG {
        return None;
    }
    let row = row_at(rect, channels, start);
    let share = |y: f32| f64::from((row.bottom() - y) / row.height()).clamp(0.0, 1.0);
    let [one, other] = [start, end].map(|y| zone.scale.frequency_at(share(y)));
    Some(zone.band((one.min(other), one.max(other))))
}

/// Zoom In for a click on the scale, or Zoom Out with Shift held.
fn clicked_zoom(response: &Response, zone: &Zone) -> Option<Request> {
    if !response.clicked() {
        return None;
    }
    let shift = response.ctx.input(|input| input.modifiers.shift);
    let zoom = ZOOMS[usize::from(shift)].1;
    Some(zone.zoom(zoom))
}
