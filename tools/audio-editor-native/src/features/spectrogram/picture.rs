//! The Spectrogram region: a picture of each channel's levels, frequency up and time across,
//! brighter where louder, worked out a few columns at a time so that no frame waits on it.

use super::analysis::Analyser;
use crate::model::project::{Project, Track};
use crate::model::spectrogram::Settings;
use crate::shared::part::{rows, sensing_region};
use eframe::egui::{Color32, ColorImage, Context, Id, Rect, Response, Sense};
use eframe::egui::{TextureHandle, TextureOptions, Ui, pos2};
use openware_native::clock::{Duration, Instant};
use openware_native::text::t;
use std::hash::{DefaultHasher, Hash, Hasher};

/// How long the pictures of one frame may spend working out their columns.
const FRAME_BUDGET: Duration = Duration::from_millis(8);

/// How many samples of each clip channel the fingerprint of a track's audio reads.
const FINGERPRINT_SAMPLES: usize = 64;

/// Colour (Roseus), Colour (classic), Grayscale and Inverse grayscale, in Scheme's order: each
/// from the quietest level that shows to the loudest, as evenly spaced stops. A spectrogram keeps
/// its own colour schemes, as a picture does, in either theme.
const SCHEMES: [&[[u8; 3]]; 4] = [
    &[
        [1, 1, 1],
        [30, 26, 92],
        [112, 33, 133],
        [200, 49, 105],
        [246, 122, 44],
        [247, 232, 160],
    ],
    &[
        [191, 191, 191],
        [76, 153, 255],
        [230, 26, 230],
        [255, 0, 0],
        [255, 255, 255],
    ],
    &[[214, 214, 214], [0, 0, 0]],
    &[[0, 0, 0], [255, 255, 255]],
];

/// What a picture shows: the track's settings, audio and rate, the visible time and its size in
/// columns and rows. A picture whose key changes starts again.
#[derive(Clone, Debug, PartialEq)]
struct Key {
    settings: Settings,
    audio: u64,
    rate: u32,
    time: [u64; 2],
    size: [usize; 2],
}

/// One channel's picture, as far as it is worked out, and its texture.
#[derive(Clone, Default)]
struct Picture {
    key: Option<Key>,
    analyser: Option<Analyser>,
    /// Each column's row levels, bottom first, left to right so far; None where no clip is.
    columns: Vec<Option<Vec<f32>>>,
    texture: Option<TextureHandle>,
    /// The picture it replaces after the view moved, shown where its columns are not worked out
    /// yet.
    stale: Option<Stale>,
}

/// A finished picture of the same track and settings at another time: its texture and the time
/// it shows.
#[derive(Clone)]
struct Stale {
    texture: TextureHandle,
    time: [f64; 2],
}

/// The whole of a texture, as a painter maps it.
const WHOLE: Rect = Rect::from_min_max(pos2(0.0, 0.0), pos2(1.0, 1.0));

/// The Spectrogram region of the track at `index` of `project` over `rect`, a row per channel,
/// left on top, each with its picture, which is decorative; then the pointer's response there,
/// which selects as the Waveform's does.
pub fn spectrogram_region(ui: &mut Ui, rect: Rect, project: &Project, index: usize) -> Response {
    let region = sensing_region(ui, rect, &t("Spectrogram"), Sense::CLICK | Sense::DRAG);
    let track = &project.tracks[index];
    for (channel, row) in rows(rect, track.channels).enumerate() {
        let id = Id::unique(("spectrogram picture", index, channel));
        let key = picture_key(track, project, row);
        show_picture(&region, (id, key), (track, channel), row);
    }
    region.response()
}

/// What the picture of `track` over `rect` shows, with the visible time of `project`'s view.
fn picture_key(track: &Track, project: &Project, rect: Rect) -> Key {
    let view = &project.view;
    let size = [rect.width(), rect.height()].map(|side| side.round().max(1.0) as usize);
    Key {
        settings: Settings::read(&track.spectrogram),
        audio: fingerprint(track),
        rate: track.rate,
        time: [view.start.to_bits(), view.end.to_bits()],
        size,
    }
}

/// A number that changes when `track`'s audio does: its clips' places and lengths and some of
/// their samples.
fn fingerprint(track: &Track) -> u64 {
    let mut hasher = DefaultHasher::new();
    for clip in &track.clips {
        clip.start.to_bits().hash(&mut hasher);
        for channel in &clip.channels {
            channel.len().hash(&mut hasher);
            let step = (channel.len() / FINGERPRINT_SAMPLES).max(1);
            let read = channel.iter().step_by(step);
            read.for_each(|sample| sample.to_bits().hash(&mut hasher));
        }
    }
    hasher.finish()
}

/// Paints the picture `id` keeps of `channel` of `track` over `rect`, working out more of its
/// columns first while the frame's budget lasts, and asks for another frame until it is done.
fn show_picture(ui: &Ui, (id, key): (Id, Key), (track, channel): (&Track, usize), rect: Rect) {
    let context = ui.ctx();
    let kept = context.data_mut(|data| data.remove_temp::<Picture>(id));
    let mut picture = kept.unwrap_or_default();
    if picture.key.as_ref() != Some(&key) {
        picture = picture.replaced(key, track);
    }
    let added = picture.work_out(track, channel, deadline(context));
    if added || picture.texture.is_none() {
        picture.paint_texture(context);
    }
    if picture.done() {
        picture.stale = None;
    } else {
        context.request_repaint();
    }
    picture.paint(ui, rect);
    context.data_mut(|data| data.insert_temp(id, picture));
}

/// When the pictures of this frame stop working out columns.
fn deadline(context: &Context) -> Instant {
    let frame = context.cumulative_frame_nr();
    let id = Id::unique("spectrogram frame budget");
    let start = || (frame, Instant::now() + FRAME_BUDGET);
    context.data_mut(|data| {
        let budget = data.get_temp_mut_or_insert_with(id, start);
        if budget.0 != frame {
            *budget = start();
        }
        budget.1
    })
}

impl Picture {
    /// A picture of `key` with no columns worked out yet.
    fn new(key: Key, track: &Track) -> Picture {
        let analyser = Analyser::new(track, key.size[1]);
        Picture {
            key: Some(key),
            analyser: Some(analyser),
            columns: Vec::new(),
            texture: None,
            stale: None,
        }
    }

    /// The picture of `key` that replaces this one, which it shows until it is worked out where
    /// it is of the same track and settings.
    fn replaced(self, key: Key, track: &Track) -> Picture {
        let stale = self.stale_for(&key);
        Picture {
            stale,
            ..Picture::new(key, track)
        }
    }

    /// What a picture of `key` shows until it is worked out: this one if it is finished, else what
    /// this one showed; nothing where the track, its settings or the height changed.
    fn stale_for(self, key: &Key) -> Option<Stale> {
        let old = self.key.as_ref()?;
        let same = [
            old.settings == key.settings,
            old.audio == key.audio,
            old.rate == key.rate,
        ];
        if same.contains(&false) || old.size[1] != key.size[1] {
            return None;
        }
        let time = old.time.map(f64::from_bits);
        if !self.done() {
            return self.stale;
        }
        let texture = self.texture?;
        Some(Stale { texture, time })
    }

    /// Paints the picture over `rect`, with the stale picture it replaces where its columns are
    /// not worked out yet.
    fn paint(&self, ui: &Ui, rect: Rect) {
        if let (Some(stale), Some(key)) = (&self.stale, &self.key) {
            let [start, end] = key.time.map(f64::from_bits);
            let x =
                |time: f64| rect.left() + ((time - start) / (end - start)) as f32 * rect.width();
            let shown = rect
                .with_min_x(x(stale.time[0]))
                .with_max_x(x(stale.time[1]));
            let done = self.columns.len() as f32 / key.size[0] as f32;
            let ahead = rect.with_min_x(rect.left() + done * rect.width());
            let painter = ui.painter().with_clip_rect(ahead.intersect(ui.clip_rect()));
            painter.image(stale.texture.id(), shown, WHOLE, Color32::WHITE);
        }
        if let Some(texture) = &self.texture {
            ui.painter()
                .image(texture.id(), rect, WHOLE, Color32::WHITE);
        }
    }

    /// The columns across and the rows up.
    fn size(&self) -> [usize; 2] {
        self.key.as_ref().map_or([1, 1], |key| key.size)
    }

    fn done(&self) -> bool {
        self.columns.len() >= self.size()[0]
    }

    /// Works out the next columns of `channel` of `track`, left to right, until `deadline`;
    /// whether it added any.
    fn work_out(&mut self, track: &Track, channel: usize, deadline: Instant) -> bool {
        let (Some(key), Some(analyser)) = (&self.key, &self.analyser) else {
            return false;
        };
        let [start, end] = key.time.map(f64::from_bits);
        let width = key.size[0];
        let before = self.columns.len();
        while self.columns.len() < width && Instant::now() < deadline {
            let column = self.columns.len() as f64 + 0.5;
            let time = start + column / width as f64 * (end - start);
            self.columns.push(analyser.column(track, channel, time));
        }
        self.columns.len() > before
    }

    /// Puts the columns worked out so far into the picture's texture, the rest left clear.
    fn paint_texture(&mut self, context: &Context) {
        let [width, height] = self.size();
        let mut pixels = vec![Color32::TRANSPARENT; width * height];
        let settings = self.key.as_ref().map(|key| key.settings);
        let colour = |level: f32| settings.map_or(Color32::TRANSPARENT, |s| shade(&s, level));
        for (x, column) in self.columns.iter().enumerate() {
            let levels = column.iter().flatten();
            for (row, level) in levels.enumerate().take(height) {
                pixels[(height - 1 - row) * width + x] = colour(*level);
            }
        }
        let image = ColorImage::new([width, height], pixels);
        match &mut self.texture {
            Some(texture) => texture.set(image, TextureOptions::NEAREST),
            None => {
                let texture = context.load_texture("spectrogram", image, TextureOptions::NEAREST);
                self.texture = Some(texture);
            }
        }
    }
}

/// The colour of `level` dB in the scheme of `settings`: the darkest of the scheme Gain plus
/// Range below 0 dB and below, its brightest at Gain below 0 dB and above.
fn shade(settings: &Settings, level: f32) -> Color32 {
    let range = settings.range as f32;
    let share = ((level + range + settings.gain as f32) / range).clamp(0.0, 1.0);
    let stops = SCHEMES[settings.scheme.min(SCHEMES.len() - 1)];
    let place = share * (stops.len() - 1) as f32;
    let below = (place.floor() as usize).min(stops.len() - 2);
    let along = place - below as f32;
    let [low, high] = [stops[below], stops[below + 1]];
    let mix = |channel: usize| {
        let (from, to) = (f32::from(low[channel]), f32::from(high[channel]));
        (from + (to - from) * along).round() as u8
    };
    Color32::from_rgb(mix(0), mix(1), mix(2))
}
