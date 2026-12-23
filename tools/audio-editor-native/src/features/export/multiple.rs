//! Export per label or track, or as a ZIP (audio.multiple-export).

use super::{dialog::radios, extension, formats, heard, lossy::OPUS_RATE, metadata, mixed};
use crate::model::project::{Project, Track};
use crate::shared::json::{Json, checked};
use crate::shared::text::translate;
use openware_native::files as disk;
use openware_native::text::t;
use openware_native::ui::Form;
use std::path::Path;

/// Export file: name sans extension, tracks, span.
type Piece<'a> = (String, Vec<&'a Track>, (f64, f64));

/// Exports into folder `path`, else a ZIP there; resolves its name.
pub(super) fn save_multiple(
    project: &Project,
    (options, split): (&Json, &str),
    path: &str,
) -> Result<Json, String> {
    let format = options.get("format").and_then(Json::as_str);
    let format = format.unwrap_or("wav");
    let tracks = heard(project, |track| track.labels.is_none())?;
    let pieces = match split {
        "labels" => by_labels(project, tracks, options)?,
        "tracks" => tracks.into_iter().map(whole).collect(),
        other => return Err(format!("{other} is not a way of splitting the files.")),
    };
    if pieces.is_empty() {
        return Err("There is no audio to export.".into());
    }
    let fixed = (format == "opus").then_some(OPUS_RATE);
    let mut files = Vec::new();
    for (at, (name, tracks, span)) in pieces.into_iter().enumerate() {
        let name = named(project, options, (at, &name))?;
        let (audio, rate) = mixed(project, (tracks, span), options, fixed)?;
        let dither = project.preferences.text("highQualityDither");
        let bytes = formats::encode(format, &audio, (rate, dither), options)?;
        let bytes = metadata::tagged(bytes, format, &project.tags);
        files.push((format!("{name}.{}", extension(format)), bytes));
    }
    let folder = Path::new(path);
    let write = |(name, bytes): &(String, Vec<u8>)| disk::write(folder.join(name), bytes);
    let written = match disk::is_folder(folder) {
        true => files.iter().try_for_each(write),
        false => disk::write(path, &zip(&files)),
    };
    written.map_err(|error| format!("{path} cannot be written: {error}"))?;
    Ok(format!("{}.zip", project.title()).as_str().into())
}

/// A track's piece: its name, 0 s to its end.
fn whole(track: &Track) -> Piece<'_> {
    (track.name.clone(), vec![track], (0.0, track.end()))
}

/// Per label: its region, or to the next label/end; maybe lead-in first.
fn by_labels<'a>(
    project: &'a Project,
    tracks: Vec<&'a Track>,
    options: &Json,
) -> Result<Vec<Piece<'a>>, String> {
    let labels = (project.tracks.iter()).find_map(|track| track.labels.as_ref());
    let labels = labels.filter(|labels| !labels.is_empty());
    let labels = labels.ok_or("There are no labels to split the audio by.")?;
    let end = tracks.iter().map(|track| track.end()).fold(0.0, f64::max);
    let before = checked(options, "includeAudioBeforeFirstLabel");
    let mut spans = vec![(project.title().to_string(), (0.0, labels[0].start))];
    spans.truncate(usize::from(before && labels[0].start > 0.0));
    for (at, label) in labels.iter().enumerate() {
        let next = labels.get(at + 1).map_or(end, |next| next.start);
        let stop = if label.end > label.start {
            label.end
        } else {
            next
        };
        spans.push((label.text.clone(), (label.start, stop.max(label.start))));
    }
    let piece = |(name, span)| (name, tracks.clone(), span);
    Ok(spans.into_iter().map(piece).collect())
}

/// File `at`'s name per naming option, unsafe characters as `_`.
fn named(project: &Project, options: &Json, (at, name): (usize, &str)) -> Result<String, String> {
    let prefix = options.get("fileNamePrefix").and_then(Json::as_str);
    let prefix = prefix.filter(|p| !p.is_empty());
    let name = match options.get("naming").and_then(Json::as_str) {
        None | Some("name") if !name.is_empty() => name.to_string(),
        None | Some("name" | "number-after") => {
            format!("{}-{:02}", prefix.unwrap_or(project.title()), at + 1)
        }
        Some("number-before") => format!("{:02}-{name}", at + 1),
        Some(other) => return Err(format!("{other} is not a way of naming the files.")),
    };
    Ok(name.replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_"))
}

/// `files` (name, bytes) as an uncompressed ZIP.
pub(super) fn zip(files: &[(String, Vec<u8>)]) -> Vec<u8> {
    let (mut archive, mut directory) = (Vec::new(), Vec::new());
    for (name, bytes) in files {
        // v2.0, no flags, stored, 1980-01-01, CRC, sizes, name length, no extra.
        let mut common = vec![20, 0, 0, 0, 0, 0, 0, 0, 0x21, 0];
        common.extend(crc32(bytes).to_le_bytes());
        common.extend((bytes.len() as u32).to_le_bytes().repeat(2));
        common.extend([name.len() as u16, 0].map(u16::to_le_bytes).concat());
        let offset = (archive.len() as u32).to_le_bytes();
        archive.extend([b"PK\x03\x04", &common[..], name.as_bytes(), bytes].concat());
        let entry = [b"PK\x01\x02\x14\0", &common[..], &[0; 10], &offset];
        directory.extend([&entry.concat(), name.as_bytes()].concat());
    }
    let count = (files.len() as u16).to_le_bytes();
    let sizes = [directory.len(), archive.len()].map(|size| (size as u32).to_le_bytes());
    let end = [&b"PK\x05\x06\0\0\0\0"[..], &count, &count, &sizes.concat()];
    [archive, directory, end.concat(), vec![0, 0]].concat()
}

/// ZIP's CRC-32.
pub(super) fn crc32(bytes: &[u8]) -> u32 {
    let bits = |crc: u32, _| (crc >> 1) ^ (0xedb8_8320 & (crc & 1).wrapping_neg());
    !(bytes.iter()).fold(!0, |crc, byte| (0..8).fold(crc ^ u32::from(*byte), bits))
}

/// Export range, split and naming radio indexes.
#[derive(Default)]
pub(super) struct Range {
    pub(super) chosen: usize,
    split: usize,
    naming: usize,
    prefix: String,
    before_first: bool,
}

/// The Name files options.
const NAMINGS: [&str; 3] = [
    "Using label/track name",
    "Numbering before label/track name",
    "Numbering after file name prefix",
];

impl Range {
    /// Export range, split and naming rows.
    pub(super) fn show(&mut self, form: &mut Form) {
        let ranges = [
            t("Entire project"),
            t("Current selection"),
            t("Multiple files"),
        ];
        radios(form, &t("Export range"), &mut self.chosen, &ranges);
        if self.multiple() {
            let splits = [t("Labels"), t("Tracks")];
            radios(form, &t("Split files based on"), &mut self.split, &splits);
            let namings = NAMINGS.map(translate);
            radios(form, &t("Name files"), &mut self.naming, &namings);
            form.text(&t("File name prefix"), &mut self.prefix);
            let before = t("Include audio before first label");
            form.checkbox(&before, &mut self.before_first);
        }
    }

    pub(super) fn multiple(&self) -> bool {
        self.chosen == 2
    }

    /// save's range option.
    pub(super) fn name(&self) -> &'static str {
        ["project", "selection", "project"][self.chosen]
    }

    /// save's split options, or none.
    pub(super) fn split(&self) -> Vec<(&'static str, Json)> {
        let naming = ["name", "number-before", "number-after"][self.naming];
        let before = Json::Bool(self.before_first);
        let options = [
            ("split", ["labels", "tracks"][self.split].into()),
            ("naming", naming.into()),
            ("fileNamePrefix", self.prefix.as_str().into()),
            ("includeAudioBeforeFirstLabel", before),
        ];
        options.into_iter().filter(|_| self.multiple()).collect()
    }
}
