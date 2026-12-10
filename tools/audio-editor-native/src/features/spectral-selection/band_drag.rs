//! Selecting frequencies in a spectrogram: a drag from off the band selects the frequencies it
//! crosses, a drag from the band's top, bottom or centre line moves that line, and a click clears
//! the band. The selected time follows the drag as in the Waveform.

use crate::model::band::Band;
use crate::model::project::Track;
use crate::model::session::Request;
use crate::model::spectrogram::FrequencyScale;
use crate::shared::json::Json;
use crate::shared::part::{row_at, rows};
use eframe::egui::{Rect, Response, Ui};
use openware_native::ui;

/// How near a band's line a drag grips it.
const GRIP_REACH: &str = "space-2";

/// The lowest frequency a drag selects, in Hz: an edge of the band lies above 0 Hz.
const LOWEST: f64 = 1.0;

/// What a drag in a spectrogram moves.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Grip {
    /// A new band, from where the drag started to where the pointer is.
    New,
    /// The band's low edge, its bottom line.
    Low,
    /// The band's high edge, its top line.
    High,
    /// The whole band by its centre line, keeping its width in octaves.
    Center,
}

/// The spectrogram of a track over a rect, with a row per channel, and its vertical scale.
struct Picture {
    rect: Rect,
    channels: usize,
    scale: FrequencyScale,
}

impl Picture {
    fn new(rect: Rect, track: &Track) -> Picture {
        Picture {
            rect,
            channels: track.channels,
            scale: FrequencyScale::of(track),
        }
    }

    /// Where `hz` lies in `row`, from the top of the window.
    fn y_of(&self, row: Rect, hz: f64) -> f32 {
        row.bottom() - self.scale.share_of(hz) as f32 * row.height()
    }

    /// The frequency at `y`, in whole Hz, in the channel row that holds `start`, where the drag
    /// started; the frequency at the row's top or bottom beyond it.
    fn hz_at(&self, start: f32, y: f32) -> f64 {
        let row = row_at(self.rect, self.channels, start);
        let share = f64::from((row.bottom() - y) / row.height()).clamp(0.0, 1.0);
        self.scale.frequency_at(share).round().max(LOWEST)
    }

    /// `row` cut to the selected frequencies of `band`, or None where they lie off the scale.
    fn band_in(&self, row: Rect, band: &Band) -> Option<Rect> {
        let top = band.high.map_or(row.top(), |hz| self.y_of(row, hz));
        let bottom = band.low.map_or(row.bottom(), |hz| self.y_of(row, hz));
        let cut = row
            .with_min_y(top.max(row.top()))
            .with_max_y(bottom.min(row.bottom()));
        (cut.height() > 0.0).then_some(cut)
    }

    /// The line of `band` within `reach` of `y`, nearest first, else a new band.
    fn grip_at(&self, band: &Band, y: f32, reach: f32) -> Grip {
        let row = row_at(self.rect, self.channels, y);
        let lines = [
            (Grip::High, band.high),
            (Grip::Low, band.low),
            (Grip::Center, band.center()),
        ];
        let distance = |hz: f64| (self.y_of(row, hz) - y).abs();
        let near = lines
            .into_iter()
            .filter_map(|(grip, hz)| Some((grip, distance(hz?))))
            .filter(|(_, away)| *away <= reach);
        let nearest = near.min_by(|one, other| one.1.total_cmp(&other.1));
        nearest.map_or(Grip::New, |(grip, _)| grip)
    }
}

/// The rows of `rect`, the spectrogram of `track` with a row per channel, cut to the selected
/// frequencies of `band`: all of each row while no frequencies are selected.
pub fn band_rows(rect: Rect, track: &Track, band: &Band) -> Vec<Rect> {
    let picture = Picture::new(rect, track);
    let cut = rows(rect, track.channels).map(|row| picture.band_in(row, band));
    cut.flatten().collect()
}

/// What the pointer's `response` over `rect`, the spectrogram of `track`, asks of the selected
/// frequencies `band`: as a drag starts, which line it grips, and clearing the band for a click
/// or a new band; while it goes on, the band it makes.
pub fn band_drag(
    ui: &Ui,
    response: &Response,
    (rect, track): (Rect, &Track),
    band: &Band,
) -> Option<Request> {
    let picture = Picture::new(rect, track);
    let id = response.id.with("band grip");
    if response.drag_started() || response.clicked() {
        let at = response.interact_pointer_pos()?;
        let grip = picture.grip_at(band, at.y, ui::size(GRIP_REACH));
        ui.data_mut(|data| data.insert_temp(id, grip));
        let clears = grip == Grip::New && !band.is_empty();
        return clears.then_some(("select.spectral-toggle", Json::Null));
    }
    let grip = ui.data(|data| data.get_temp::<Grip>(id));
    let origin = ui.input(|input| input.pointer.press_origin())?;
    let now = response
        .interact_pointer_pos()
        .filter(|_| response.dragged())?;
    let hz = |y: f32| picture.hz_at(origin.y, y);
    let moved = moved_band(grip?, band, (hz(origin.y), hz(now.y)))?;
    let edges = moved.members().into_iter();
    let given = edges.filter(|(_, hz)| *hz != Json::Null);
    Some(("select.frequencies", Json::object(given)))
}

/// The band a drag gripping `grip` of `band` makes, from the frequency where it started to the
/// one under the pointer; None while it makes no band the selection takes, as when an edge would
/// pass the other.
fn moved_band(grip: Grip, band: &Band, (from, to): (f64, f64)) -> Option<Band> {
    let moved = match grip {
        Grip::New => Band {
            low: Some(from.min(to)),
            high: Some(from.max(to)),
        },
        Grip::Low => Band {
            low: Some(to),
            ..*band
        },
        Grip::High => Band {
            high: Some(to),
            ..*band
        },
        Grip::Center => Band::around(to, band.octaves()?),
    };
    moved.fits().then_some(moved)
}
