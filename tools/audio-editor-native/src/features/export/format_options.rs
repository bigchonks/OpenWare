//! The Export Audio dialog's Format and the options that change with it (audio.export-formats).

use super::aiff::AIFF_ENCODINGS;
use super::dialog::choice;
use super::lossy::MP3_RATES;
use super::wav::{ENCODINGS, Encoding};
use crate::shared::json::Json;
use crate::shared::text::translate;
use openware_native::text::{t, t_with};
use openware_native::ui::{self, Form};

/// What the Format combobox offers.
const FORMATS: [&str; 6] = [
    "WAV (Microsoft)",
    "Other uncompressed files",
    "MP3 Files",
    "Ogg Vorbis Files",
    "Opus Files",
    "FLAC Files",
];

/// The headers of Other uncompressed files, each with the format save takes for it.
const HEADERS: [(&str, &str); 2] = [("AIFF (Apple/SGI)", "aiff"), ("WAV (Microsoft)", "wav")];

/// MP3's Bit Rate Modes, each with the bitrateMode save takes for it.
const MODES: [(&str, &str); 4] = [
    ("Preset", "preset"),
    ("Variable", "variable"),
    ("Average", "average"),
    ("Constant", "constant"),
];

/// The Quality options of MP3's Preset and Variable modes; Average and Constant offer rates.
const LEVELS: [&[&str]; 2] = [
    &[
        "Insane, 320 kbps",
        "Extreme, 220-260 kbps",
        "Standard, 170-210 kbps",
        "Medium, 145-185 kbps",
    ],
    &[
        "0, 220-260 kbps (Best Quality)",
        "1, 200-250 kbps",
        "2, 170-210 kbps",
        "3, 155-195 kbps",
        "4, 145-185 kbps",
        "5, 110-150 kbps",
        "6, 95-135 kbps",
        "7, 80-120 kbps",
        "8, 65-105 kbps",
        "9, 45-85 kbps (Smaller files)",
    ],
];

/// Opus's bit rates, in kbps.
const OPUS_RATES: [usize; 14] = [6, 8, 16, 24, 32, 40, 48, 64, 80, 96, 128, 160, 192, 256];

/// The format chosen in Export Audio and the options of each format, kept while another is shown.
pub struct FormatOptions {
    format: usize,
    header: usize,
    encoding: usize,
    mode: usize,
    /// The Quality chosen in each Bit Rate Mode.
    mp3: [usize; 4],
    vorbis: usize,
    opus: usize,
    level: usize,
    depth: usize,
}

impl Default for FormatOptions {
    /// WAV, and each format's defaults: Signed 16-bit PCM, MP3 at Preset Standard or 128 kbps,
    /// Ogg Vorbis at quality 5, Opus at 128 kbps and FLAC at level 5 in 16 bits.
    fn default() -> FormatOptions {
        FormatOptions {
            format: 0,
            header: 0,
            encoding: 0,
            mode: 0,
            mp3: [2, 2, 5, 5],
            vorbis: 5,
            opus: 10,
            level: 5,
            depth: 0,
        }
    }
}

impl FormatOptions {
    /// The format save takes for the format chosen, which is also its extension.
    pub fn id(&self) -> &'static str {
        match self.format {
            0 => "wav",
            1 => HEADERS[self.header].1,
            2 => "mp3",
            3 => "ogg",
            4 => "opus",
            _ => "flac",
        }
    }

    /// Chooses the Format option named `name`, e.g. FLAC Files.
    pub(super) fn choose(&mut self, name: &str) {
        let at = FORMATS.iter().position(|format| *format == name);
        self.format = at.unwrap_or(self.format);
    }

    /// The Format combobox, then a row for each option of the format chosen.
    pub fn show(&mut self, form: &mut Form) {
        choice(
            form,
            &t("Format"),
            &FORMATS.map(translate),
            &mut self.format,
        );
        match self.format {
            0 | 1 => self.uncompressed(form),
            2 => self.mp3(form),
            3 => self.vorbis_quality(form),
            4 => {
                let rates = OPUS_RATES.map(|rate| kbps(&rate));
                choice(form, &t("Bit Rate"), &rates, &mut self.opus);
            }
            _ => self.flac(form),
        }
    }

    /// FLAC's Level, from 0 (fastest) to 8 (best), and Bit Depth.
    fn flac(&mut self, form: &mut Form) {
        let levels: Vec<String> = (0..=8).map(level_name).collect();
        choice(form, &t("Level"), &levels, &mut self.level);
        let depths = [16, 24].map(|bits| t_with("{bits} bit", &[("bits", &bits)]));
        choice(form, &t("Bit Depth"), &depths, &mut self.depth);
    }

    /// Ogg Vorbis's Quality slider, from 0 to 10, with the quality beside it.
    fn vorbis_quality(&mut self, form: &mut Form) {
        let name = t("Quality");
        form.row(&name, |ui| {
            let mut quality = self.vorbis as f64;
            ui::Slider::new(&name, &mut quality, 0.0..=10.0)
                .step(1.0)
                .show(ui);
            self.vorbis = quality.round() as usize;
            ui.label(self.vorbis.to_string());
        });
    }

    /// Other uncompressed files' Header, then the Encoding of WAV or of the header chosen.
    fn uncompressed(&mut self, form: &mut Form) {
        if self.format == 1 {
            choice(
                form,
                &t("Header"),
                &HEADERS.map(|(name, _)| translate(name)),
                &mut self.header,
            );
        }
        let encodings = self.encodings();
        self.encoding = self.encoding.min(encodings.len() - 1);
        let names: Vec<String> = encodings
            .iter()
            .map(|encoding| translate(encoding.name))
            .collect();
        choice(form, &t("Encoding"), &names, &mut self.encoding);
    }

    /// MP3's Bit Rate Mode, then the Quality of the mode chosen.
    fn mp3(&mut self, form: &mut Form) {
        choice(
            form,
            &t("Bit Rate Mode"),
            &MODES.map(|(name, _)| translate(name)),
            &mut self.mode,
        );
        let options = LEVELS.get(self.mode).map_or_else(mp3_rates, |levels| {
            levels.iter().map(|level| translate(level)).collect()
        });
        choice(form, &t("Quality"), &options, &mut self.mp3[self.mode]);
    }

    /// The encodings of the format chosen, WAV's or AIFF's.
    fn encodings(&self) -> &'static [Encoding] {
        match self.id() {
            "aiff" => &AIFF_ENCODINGS,
            _ => &ENCODINGS,
        }
    }

    /// The options save takes for the format chosen and its settings.
    pub fn options(&self) -> Vec<(&'static str, Json)> {
        let number = |value: usize| Json::Number(value as f64);
        let mut options = vec![("format", self.id().into())];
        options.extend(match self.id() {
            "wav" | "aiff" => vec![("encoding", self.encodings()[self.encoding].id.into())],
            "mp3" => self.mp3_options(),
            "ogg" => vec![("quality", number(self.vorbis))],
            "opus" => vec![("bitrate", number(OPUS_RATES[self.opus]))],
            _ => vec![
                ("level", number(self.level)),
                ("bitDepth", number(16 + 8 * self.depth)),
            ],
        });
        options
    }

    /// MP3's bitrateMode, with the quality of Preset and Variable or the bitrate of the others.
    fn mp3_options(&self) -> Vec<(&'static str, Json)> {
        let chosen = self.mp3[self.mode];
        let value = match self.mode {
            0 | 1 => ("quality", chosen),
            _ => ("bitrate", MP3_RATES[MP3_RATES.len() - 1 - chosen] as usize),
        };
        vec![
            ("bitrateMode", MODES[self.mode].1.into()),
            (value.0, Json::Number(value.1 as f64)),
        ]
    }
}

/// The Quality options of MP3's Average and Constant modes: its rates, from the highest.
fn mp3_rates() -> Vec<String> {
    let rates = MP3_RATES.iter().rev();
    rates.map(|rate| kbps(&(*rate as u16))).collect()
}

/// A bit rate as Bit Rate and Quality offer it, such as 128 kbps.
fn kbps(rate: &dyn std::fmt::Display) -> String {
    t_with("{rate} kbps", &[("rate", rate)])
}

/// FLAC's Level `level` as the Level combobox offers it: 0 is the fastest and 8 the best.
fn level_name(level: usize) -> String {
    match level {
        0 => t("0 (fastest)"),
        8 => t("8 (best)"),
        other => other.to_string(),
    }
}
