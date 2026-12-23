//! File > Import > Raw Data (audio.raw-import): headerless audio, a track per file.
//! Tools > Sample Data Import (audio.sample-data): a track from a text file of samples.

use crate::model::{project::Project, project::Track, session::Request};
use crate::shared::chosen_files::{files, files_argument, name_and_path, track_name};
use crate::shared::json::{Json, number, set};
use crate::shared::text::translate;
use crate::shared::{decode::Audio, decode::interleaved_audio};
use eframe::egui::{Id, Ui};
use openware_native::files::{self as disk, Ask};
use openware_native::text::{t, t_with};
use openware_native::ui::{self, Choice, Form};

const NAME: &str = "Import Raw Data";
const SAMPLE_DATA: &str = "Sample Data Import";

/// Invalid data handling options: (arg, name).
const HANDLING: [(&str, &str); 2] = [("throw", "Throw Error"), ("zero", "Read as Zero")];

/// Encodings: (arg, name); WIDTHS gives bytes per sample.
const ENCODINGS: [(&str, &str); 8] = [
    ("pcm16", "Signed 16-bit PCM"),
    ("pcm24", "Signed 24-bit PCM"),
    ("pcm32", "Signed 32-bit PCM"),
    ("pcm8u", "Unsigned 8-bit PCM"),
    ("float32", "32-bit float"),
    ("float64", "64-bit float"),
    ("ulaw", "U-Law"),
    ("alaw", "A-Law"),
];
const WIDTHS: [usize; 8] = [2, 3, 4, 1, 4, 8, 1, 1];

const ORDERS: [(&str, &str); 4] = [
    ("none", "No endianness"),
    ("little", "Little-endian"),
    ("big", "Big-endian"),
    ("default", "Default endianness"),
];

/// Spinbuttons: (arg, name, maximum).
const NUMBERS: [(&str, &str, f64); 3] = [
    ("startOffset", "Start offset (bytes)", f64::MAX),
    ("amountToImport", "Amount to import (%)", 100.0),
    ("sampleRate", "Sample rate (Hz)", 768_000.0),
];

/// Dialog guess: mono 16-bit little-endian PCM at `rate`.
pub(super) fn guess(rate: u32) -> Json {
    Json::object([
        ("files", Json::Null),
        ("encoding", "pcm16".into()),
        ("byteOrder", "little".into()),
        ("channels", Json::Number(1.0)),
        ("startOffset", Json::Number(0.0)),
        ("amountToImport", Json::Number(100.0)),
        ("sampleRate", Json::Number(rate.into())),
    ])
}

/// Imports each file as a new track; unset settings use the guess.
pub(super) fn import_raw(project: &mut Project, args: &Json) -> Result<Json, String> {
    let settings = args.over(Some(&guess(project.rate)));
    let tracks = files(args).iter().map(|file| read(file, &settings));
    super::add_tracks(project, tracks.collect::<Result<_, _>>()?)
}

fn read<'a>(file: &'a Json, settings: &Json) -> Result<(&'a str, Track), String> {
    let (name, path) = name_and_path(file);
    let audio = decode(&disk::read(path).unwrap_or_default(), settings);
    let audio = audio.ok_or_else(|| format!("{name} holds no audio with these settings."))?;
    let track = Track::new(&track_name(name), audio.rate, audio.channels);
    Ok((name, track))
}

/// A mono track at the project rate from the file's values (one per line, -1 to 1).
pub(super) fn import_sample_data(project: &mut Project, args: &Json) -> Result<Json, String> {
    let file = files(args).first().map(name_and_path);
    let (name, path) = file.ok_or("Choose a text file of sample values.")?;
    let text = disk::read_text(path).map_err(|_| format!("{name} cannot be read."))?;
    let zero = args.get("invalidDataHandling").and_then(Json::as_str) == Some("zero");
    let lines = text.lines().map(str::trim).enumerate();
    let samples = lines
        .filter(|(_, line)| !line.is_empty())
        .map(|(at, line)| match line.parse::<f32>() {
            Ok(value) if value.abs() <= 1.0 => Ok(value),
            _ if zero => Ok(0.0),
            _ => Err(format!("{SAMPLE_DATA} cannot read line {}: {line}", at + 1)),
        });
    let samples = samples.collect::<Result<_, String>>()?;
    project.add_track(Track::new(&track_name(name), project.rate, vec![samples]));
    project.push_step(SAMPLE_DATA, format!("Imported sample data from {name}"));
    Ok(Json::Null)
}

/// `bytes` decoded with `settings`; None without a whole frame.
pub(super) fn decode(bytes: &[u8], settings: &Json) -> Option<Audio> {
    let encoding = settings.get("encoding").and_then(Json::as_str)?;
    let width = WIDTHS[ENCODINGS.iter().position(|(arg, _)| *arg == encoding)?];
    let big = match settings.get("byteOrder").and_then(Json::as_str) {
        Some("big") => true,
        Some("default") => cfg!(target_endian = "big"),
        _ => false,
    };
    let channels = number(settings, "channels").clamp(1.0, 16.0) as usize;
    let data = bytes.get(number(settings, "startOffset").max(0.0) as usize..)?;
    let share = number(settings, "amountToImport").clamp(0.0, 100.0) / 100.0;
    let frames = ((data.len() / (width * channels)) as f64 * share) as usize;
    let words = data.chunks_exact(width).take(frames * channels);
    let samples = words.map(|word| sample(word, encoding, big)).collect();
    let rate = number(settings, "sampleRate").clamp(1.0, 768_000.0) as u32;
    interleaved_audio(rate, channels, samples).filter(|_| frames > 0)
}

/// A stored word's sample, -1 to 1.
fn sample(word: &[u8], encoding: &str, big: bool) -> f32 {
    let mut bytes = [0; 8];
    let (width, shift) = (word.len(), 64 - 8 * word.len() as u32);
    for (at, byte) in word.iter().enumerate() {
        bytes[if big { width - 1 - at } else { at }] = *byte;
    }
    let value = u64::from_le_bytes(bytes);
    match encoding {
        "pcm8u" => (f32::from(word[0]) - 128.0) / 128.0,
        "float32" => f32::from_bits(value as u32),
        "float64" => f64::from_bits(value) as f32,
        "ulaw" | "alaw" => companded(word[0], encoding == "ulaw"),
        _ => ((value << shift) as i64 >> shift) as f32 / 2f32.powi(8 * width as i32 - 1),
    }
}

/// A G.711 µ-law or A-law byte's sample.
fn companded(byte: u8, mu: bool) -> f32 {
    let byte = if mu { !byte } else { byte ^ 0x55 };
    let (exponent, mantissa) = (i32::from((byte >> 4) & 7), i32::from(byte & 15));
    let magnitude = match (mu, exponent) {
        (true, _) => (((mantissa << 3) + 0x84) << exponent) - 0x84,
        (false, 0) => (mantissa << 4) + 8,
        (false, _) => ((mantissa << 4) + 0x108) << (exponent - 1),
    };
    let negative = (byte & 0x80 != 0) == mu;
    magnitude as f32 / if negative { -32768.0 } else { 32768.0 }
}

/// Asks for files, which Import Raw Data opens on with its guess at `rate`.
pub fn choose_raw(ui: &Ui, rate: u32) {
    let dialog = Ask::new(t("Select any uncompressed audio file"));
    choose(ui, NAME, dialog.any(t("All files")), guess(rate));
}

/// Tools > Sample Data Import: asks for a text file, which its dialog opens on.
pub fn choose_sample_data(ui: &Ui) {
    let dialog = Ask::new(translate(SAMPLE_DATA)).kind(t("Text files"), &["txt"]);
    let handling = Json::object([("invalidDataHandling", HANDLING[0].0.into())]);
    choose(ui, SAMPLE_DATA, dialog, handling);
}

/// Where the settings dialog `name` opens with are kept until its files are chosen.
fn settings_id(name: &str) -> Id {
    Id::unique(name).with("settings")
}

/// Asks for files with `dialog`, on which dialog `name` then opens with `settings`.
fn choose(ui: &Ui, name: &'static str, dialog: Ask, settings: Json) {
    ui.data_mut(|data| data.insert_temp(settings_id(name), settings));
    disk::ask(name, disk::open(&dialog.several()));
}

/// Opens dialog `name` on the files chosen for it, once they are.
fn open_on_chosen(ui: &Ui, name: &str) {
    if let Some(paths) = disk::picked(name) {
        let settings = ui.data(|data| data.get_temp::<Json>(settings_id(name)));
        let args = files_argument(&paths).over(settings.as_ref());
        ui.data_mut(|data| data.insert_temp(Id::unique(name), args));
    }
}

/// Whether either import dialog is open.
pub fn importing(ui: &Ui) -> bool {
    let open = |name| ui.data(|data| data.get_temp::<Json>(Id::unique(name)).is_some());
    open(NAME) || open(SAMPLE_DATA)
}

/// The open import dialog; file.import-raw on Import, tools.sample-data-import on Apply.
pub fn import_dialogs(ui: &Ui) -> Option<Request> {
    [NAME, SAMPLE_DATA]
        .into_iter()
        .for_each(|name| open_on_chosen(ui, name));
    let raw = settings_dialog(ui, (NAME, &t("Import")), raw_settings);
    let handling = t("Invalid data handling");
    let sample = settings_dialog(ui, (SAMPLE_DATA, &t("Apply")), |form, args| {
        choice(form, args, ("invalidDataHandling", &handling), &HANDLING);
    });
    let sample = sample.map(|args| ("tools.sample-data-import", args));
    raw.map(|args| ("file.import-raw", args)).or(sample)
}

/// Dialog `name` with the settings `body` shows; returns them once `button` is pressed.
fn settings_dialog(
    ui: &Ui,
    (name, button): (&str, &str),
    body: impl FnOnce(&mut Form, &mut Json),
) -> Option<Json> {
    let id = Id::unique(name);
    let mut args = ui.data(|data| data.get_temp::<Json>(id))?;
    let title = translate(name);
    let shown = ui::dialog(ui.ctx(), &title, |ui| {
        ui::form(ui, &title, |form| body(form, &mut args));
        ui::dialog_buttons(ui, button, true)
    });
    let (pressed, cancel) = (
        shown.inner == Some(Choice::Apply),
        shown.inner == Some(Choice::Cancel),
    );
    if !(pressed || cancel || shown.dismissed) {
        ui.data_mut(|data| data.insert_temp(id, args));
        return None;
    }
    ui.data_mut(|data| data.remove::<Json>(id));
    pressed.then_some(args)
}

/// Import Raw Data's settings.
fn raw_settings(form: &mut Form, args: &mut Json) {
    choice(form, args, ("encoding", &t("Encoding")), &ENCODINGS);
    choice(form, args, ("byteOrder", &t("Byte order")), &ORDERS);
    let channels = (1..=16).map(|count| match count {
        1 => t("1 Channel (Mono)"),
        2 => t("2 Channels (Stereo)"),
        _ => t_with("{count} Channels", &[("count", &count)]),
    });
    let channels: Vec<_> = channels.collect();
    let names: Vec<_> = channels.iter().map(String::as_str).collect();
    let chosen = number(args, "channels") as usize;
    if let Some(picked) = form.dropdown(&t("Channels"), &names, chosen.saturating_sub(1)) {
        set(args, "channels", Json::Number(picked as f64 + 1.0));
    }
    for (arg, name, most) in NUMBERS {
        let mut value = number(args, arg);
        let name = translate(name);
        form.number(ui::Number::new(&name, &mut value, 0.0..=most));
        set(args, arg, Json::Number(value));
    }
}

/// A combobox `name` setting `arg` to one of `options` (arg, name).
fn choice(form: &mut Form, args: &mut Json, (arg, name): (&str, &str), options: &[(&str, &str)]) {
    let now = args.get(arg).and_then(Json::as_str);
    let chosen = options.iter().position(|(option, _)| Some(*option) == now);
    let names: Vec<String> = options.iter().map(|(_, name)| translate(name)).collect();
    let names: Vec<&str> = names.iter().map(String::as_str).collect();
    if let Some(picked) = form.dropdown(name, &names, chosen.unwrap_or_default()) {
        set(args, arg, Json::String(options[picked].0.to_string()));
    }
}
