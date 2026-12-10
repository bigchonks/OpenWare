//! How a track is drawn, as a waveform, a spectrogram or both, the settings of its spectrogram and
//! the frequency scales its vertical scale can take (audio.spectrogram).

use crate::model::field::{Choices, Field, Kind};
use crate::model::project::Track;
use crate::shared::json::Json;

/// How a track is drawn: the Track menu's Waveform and Spectrogram, or both one above the other
/// while Multi-view is on.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum TrackView {
    #[default]
    Waveform,
    Spectrogram,
    Multi,
}

impl TrackView {
    /// The name the session's state gives it.
    pub fn name(self) -> &'static str {
        match self {
            TrackView::Waveform => "waveform",
            TrackView::Spectrogram => "spectrogram",
            TrackView::Multi => "multi",
        }
    }

    /// The view called `name`, as the state names it.
    pub fn named(name: &str) -> Option<TrackView> {
        let views = [
            TrackView::Waveform,
            TrackView::Spectrogram,
            TrackView::Multi,
        ];
        views.into_iter().find(|view| view.name() == name)
    }

    /// The share of a track's audio, below the clips' title bars, that its spectrogram takes in
    /// this view, or would take in Spectrogram view while it shows none.
    pub fn spectrogram_share(self) -> f64 {
        match self {
            TrackView::Multi => 1.0 - MULTI_VIEW_SPLIT,
            _ => 1.0,
        }
    }
}

/// The height of a clip's title bar in pixels, the theme's control-height-small, which the
/// interface takes from the theme: the headless session counts the pixel rows below it.
const TITLE_BAR_HEIGHT: f64 = 24.0;

/// The most pixel rows track.spectrogram gives a channel, however tall its track.
const MOST_ROWS: f64 = 4096.0;

impl Track {
    /// How the track is drawn and its spectrogram settings, as the state and the project file
    /// give them.
    pub fn view_members(&self) -> [(&'static str, Json); 2] {
        [
            ("view", self.view.name().into()),
            ("spectrogram", self.spectrogram.clone()),
        ]
    }
}

/// Where Multi-view's divider starts: the waveform takes this share of the height, at the top.
pub const MULTI_VIEW_SPLIT: f64 = 0.5;

const SCALES: Choices = &[
    ("Linear", "linear"),
    ("Logarithmic", "logarithmic"),
    ("Mel", "mel"),
    ("Bark", "bark"),
    ("ERB", "erb"),
    ("Period", "period"),
];

const SCHEMES: Choices = &[
    ("Color (Roseus)", "color-roseus"),
    ("Color (classic)", "color-classic"),
    ("Grayscale", "grayscale"),
    ("Inverse grayscale", "inverse-grayscale"),
];

const ALGORITHMS: Choices = &[
    ("Frequencies", "frequencies"),
    ("Reassignment", "reassignment"),
    ("Pitch (EAC)", "pitch-eac"),
];

const WINDOW_SIZES: Choices = &[
    ("8", "8"),
    ("16", "16"),
    ("32", "32"),
    ("64", "64"),
    ("128", "128"),
    ("256", "256"),
    ("512", "512"),
    ("1024", "1024"),
    ("2048", "2048"),
    ("4096", "4096"),
    ("8192", "8192"),
    ("16384", "16384"),
    ("32768", "32768"),
];

/// The window shapes, in the order of the Frequency Analysis window functions, which share them.
const WINDOW_TYPES: Choices = &[
    ("Rectangular", "rectangular"),
    ("Bartlett", "bartlett"),
    ("Hamming", "hamming"),
    ("Hann", "hann"),
    ("Blackman", "blackman"),
    ("Blackman-Harris", "blackman-harris"),
    ("Welch", "welch"),
    ("Gaussian(a=2.5)", "gaussian-a-2.5"),
    ("Gaussian(a=3.5)", "gaussian-a-3.5"),
    ("Gaussian(a=4.5)", "gaussian-a-4.5"),
];

const ZERO_PADDING_FACTORS: Choices =
    &[("1", "1"), ("2", "2"), ("4", "4"), ("8", "8"), ("16", "16")];

/// The highest frequency either end of the vertical scale may be set to, in Hz.
const HIGHEST_FREQUENCY: f64 = 100_000.0;

pub const SCALE: Field = Field::choice("scale", "Scale", SCALES).at(2.0);
pub const MIN_FREQUENCY: Field = Field::number(
    "minFrequency",
    "Min Frequency (Hz)",
    (0.0, HIGHEST_FREQUENCY),
)
.plain();
pub const MAX_FREQUENCY: Field = Field::number(
    "maxFrequency",
    "Max Frequency (Hz)",
    (0.0, HIGHEST_FREQUENCY),
)
.plain()
.at(20_000.0);
const GAIN: Field = Field::number("gain", "Gain (dB)", (0.0, 100.0))
    .plain()
    .at(20.0);
const RANGE: Field = Field::number("range", "Range (dB)", (1.0, 300.0))
    .plain()
    .at(80.0);
const HIGH_BOOST: Field = Field::number("highBoost", "High boost (dB/dec)", (0.0, 60.0)).plain();
const SCHEME: Field = Field::choice("scheme", "Scheme", SCHEMES);
const ALGORITHM: Field = Field::choice("algorithm", "Algorithm", ALGORITHMS);
const WINDOW_SIZE: Field = Field::choice("windowSize", "Window size", WINDOW_SIZES).at(8.0);
const WINDOW_TYPE: Field = Field::choice("windowType", "Window type", WINDOW_TYPES).at(3.0);
const ZERO_PADDING_FACTOR: Field = Field::choice(
    "zeroPaddingFactor",
    "Zero padding factor",
    ZERO_PADDING_FACTORS,
)
.at(1.0);

/// The settings of Spectrogram Settings, in the dialog's order.
pub const SETTINGS: [Field; 11] = [
    SCALE,
    MIN_FREQUENCY,
    MAX_FREQUENCY,
    GAIN,
    RANGE,
    HIGH_BOOST,
    SCHEME,
    ALGORITHM,
    WINDOW_SIZE,
    WINDOW_TYPE,
    ZERO_PADDING_FACTOR,
];

/// The settings a track's spectrogram starts with.
pub fn default_settings() -> Json {
    Json::object(SETTINGS.map(|field| (field.arg, field.default_value())))
}

/// `settings` with the values `args` gives typed in, as OK in Spectrogram Settings keeps them;
/// the problem when one is not a value its setting takes, or Max Frequency is not above Min.
pub fn changed_settings(settings: &Json, args: &Json) -> Result<Json, String> {
    let mut values = Vec::new();
    for field in SETTINGS {
        let kept = settings.get(field.arg).cloned();
        let value = given(&field, args)?
            .or(kept)
            .unwrap_or(field.default_value());
        values.push((field.arg, value));
    }
    let changed = Json::object(values);
    let read = Settings::read(&changed);
    if read.max_frequency <= read.min_frequency {
        let low = read.min_frequency;
        return Err(format!(
            "Max Frequency (Hz) has to be above Min Frequency (Hz), {low}."
        ));
    }
    Ok(changed)
}

/// The value `args` gives the setting `field`, if it gives one; the problem when the setting
/// cannot take it.
fn given(field: &Field, args: &Json) -> Result<Option<Json>, String> {
    let Some(value) = args.get(field.arg) else {
        return Ok(None);
    };
    if let Some(refusal) = field.refusal(value) {
        return Err(refusal);
    }
    let label = field.label;
    let accepted = field.accepts(value);
    accepted
        .map(Some)
        .ok_or_else(|| format!("{label} cannot be {value}."))
}

/// A track's spectrogram settings as the analysis and the picture use them.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Settings {
    pub scale: &'static str,
    pub min_frequency: f64,
    pub max_frequency: f64,
    pub gain: f64,
    pub range: f64,
    pub high_boost: f64,
    /// The index of the colour scheme among Scheme's options.
    pub scheme: usize,
    pub algorithm: &'static str,
    /// The window's length in samples.
    pub window_size: usize,
    /// The index of the window's shape among Window type's options.
    pub window_type: usize,
    pub zero_padding: usize,
}

impl Settings {
    /// The settings `values` holds, as changed_settings keeps them.
    pub fn read(values: &Json) -> Settings {
        let number = |field: &Field| {
            let value = values.get(field.arg).and_then(Json::as_f64);
            value.unwrap_or(field.default)
        };
        Settings {
            scale: option_value(&SCALE, values),
            min_frequency: number(&MIN_FREQUENCY),
            max_frequency: number(&MAX_FREQUENCY),
            gain: number(&GAIN),
            range: number(&RANGE),
            high_boost: number(&HIGH_BOOST),
            scheme: option_index(&SCHEME, values),
            algorithm: option_value(&ALGORITHM, values),
            window_size: whole_option(&WINDOW_SIZE, values),
            window_type: option_index(&WINDOW_TYPE, values),
            zero_padding: whole_option(&ZERO_PADDING_FACTOR, values),
        }
    }
}

/// The index of the option of the combobox `field` that `values` holds, else its default's.
fn option_index(field: &Field, values: &Json) -> usize {
    let value = values.get(field.arg);
    let index = value.and_then(|value| field.option_index(value));
    index.unwrap_or(field.default as usize)
}

/// The arg value of the option of the combobox `field` that `values` holds.
fn option_value(field: &Field, values: &Json) -> &'static str {
    let Kind::Choice(options) = field.kind else {
        return "";
    };
    options[option_index(field, values)].1
}

/// The number the option of the combobox `field` that `values` holds stands for.
fn whole_option(field: &Field, values: &Json) -> usize {
    option_value(field, values).parse().unwrap_or(1)
}

/// The frequencies at the bottom and top of a spectrogram's vertical scale, and how frequencies
/// are spaced between them.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FrequencyScale {
    /// Linear, logarithmic, mel, bark, erb or period.
    pub kind: &'static str,
    pub bottom: f64,
    pub top: f64,
}

impl FrequencyScale {
    /// The scale of `track`'s spectrogram: its settings' Min and Max Frequency, kept below half
    /// the track's rate, and above 1 Hz where the scale has no place for 0 Hz.
    pub fn of(track: &Track) -> FrequencyScale {
        let settings = Settings::read(&track.spectrogram);
        let nyquist = track.rate() / 2.0;
        let lowest = if needs_positive(settings.scale) {
            1.0
        } else {
            0.0
        };
        let top = settings
            .max_frequency
            .clamp(lowest + 1.0, nyquist.max(lowest + 1.0));
        let bottom = settings.min_frequency.clamp(lowest, top - 1.0);
        FrequencyScale {
            kind: settings.scale,
            bottom,
            top,
        }
    }

    /// Where `frequency` lies on the scale, as a share of its height from the bottom.
    pub fn share_of(&self, frequency: f64) -> f64 {
        let [bottom, top] = [self.bottom, self.top].map(|end| warp(self.kind, end));
        (warp(self.kind, frequency) - bottom) / (top - bottom)
    }

    /// The frequency at `share` of the scale's height from the bottom.
    pub fn frequency_at(&self, share: f64) -> f64 {
        let [bottom, top] = [self.bottom, self.top].map(|end| warp(self.kind, end));
        unwarp(self.kind, bottom + share * (top - bottom))
    }

    /// The scale zoomed by `factor` about its middle, less than 1 zooming in, within `lowest`
    /// and `highest` Hz.
    pub fn zoomed(&self, factor: f64, (lowest, highest): (f64, f64)) -> FrequencyScale {
        let [bottom, top] = [self.bottom, self.top].map(|end| warp(self.kind, end));
        let (middle, half) = ((bottom + top) / 2.0, (top - bottom) / 2.0 * factor);
        let [bottom, top] = [middle - half, middle + half].map(|end| unwarp(self.kind, end));
        let top = top.clamp(lowest + 1.0, highest);
        FrequencyScale {
            bottom: bottom.clamp(lowest, top - 1.0),
            top,
            ..*self
        }
    }
}

/// Whether the scale `kind` has no place for 0 Hz.
pub fn needs_positive(kind: &str) -> bool {
    matches!(kind, "logarithmic" | "period")
}

/// `frequency` in the units the scale `kind` spaces evenly.
fn warp(kind: &str, frequency: f64) -> f64 {
    let frequency = frequency.max(0.0);
    match kind {
        "logarithmic" => frequency.max(1.0).ln(),
        "mel" => 1127.0 * (1.0 + frequency / 700.0).ln(),
        "bark" => bark(frequency),
        "erb" => 11.17268 * (1.0 + 46.06538 * frequency / (frequency + 14678.49)).ln(),
        "period" => -1.0 / frequency.max(1.0),
        _ => frequency,
    }
}

/// The frequency `value`, in the units of the scale `kind`, stands for.
fn unwarp(kind: &str, value: f64) -> f64 {
    match kind {
        "logarithmic" => value.exp(),
        "mel" => 700.0 * ((value / 1127.0).exp() - 1.0),
        "bark" => from_bark(value),
        "erb" => {
            let grown = (value / 11.17268).exp() - 1.0;
            14678.49 * grown / (46.06538 - grown).max(1e-9)
        }
        "period" => -1.0 / value.min(-1e-9),
        _ => value,
    }
}

/// `frequency` on the Bark scale, as Traunmüller gives it, with his corrections at either end.
fn bark(frequency: f64) -> f64 {
    let z = 26.81 * frequency / (1960.0 + frequency) - 0.53;
    if z < 2.0 {
        z + 0.15 * (2.0 - z)
    } else if z > 20.1 {
        z + 0.22 * (z - 20.1)
    } else {
        z
    }
}

/// The frequency at `z` on the Bark scale, undoing `bark`.
fn from_bark(z: f64) -> f64 {
    let z = if z < 2.0 {
        (z - 0.3) / 0.85
    } else if z > 20.1 {
        (z + 4.422) / 1.22
    } else {
        z
    };
    1960.0 * (z + 0.53) / (26.28 - z)
}

/// How many pixel rows each channel of `track`'s spectrogram has: its share of the track's height
/// below the clips' title bars, split among the channels.
pub fn picture_rows(track: &Track) -> usize {
    let audio = (track.height - TITLE_BAR_HEIGHT).max(1.0);
    let share = track.view.spectrogram_share();
    let rows = audio * share / track.channels.max(1) as f64;
    rows.floor().clamp(1.0, MOST_ROWS) as usize
}
