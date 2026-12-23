//! Contrast Analysis (audio.contrast); Analyze side windows.

use crate::model::contrast::{Contrast, Measured};
use crate::model::project::{Project, Selection};
use crate::model::{process::selected_audio, session::Request};
use crate::shared::chosen_files::picked_file;
use crate::shared::typed_text::TIME_WIDTH;
use crate::shared::{json::Json, text::translate, time::format_time, time::parse_time};
use eframe::egui::Ui;
use openware_native::files::{self, Ask};
use openware_native::{text::t, text::t_with, ui};
use std::fmt::Display;

/// The dialog Export opens, by the name it is kept under.
const EXPORT: &str = "contrast.export";

/// Analyze menu item.
pub const NAME: &str = "Contrast";

/// As Measure foreground.
pub(super) fn foreground(project: &mut Project, args: &Json) -> Result<Json, String> {
    keep(project, args, |contrast| &mut contrast.foreground)
}

/// As Measure background.
pub(super) fn background(project: &mut Project, args: &Json) -> Result<Json, String> {
    keep(project, args, |contrast| &mut contrast.background)
}

/// As Reset: clears both.
pub(super) fn reset(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.effects.contrast = Contrast::default();
    Ok(Json::Null)
}

/// A part the window measures: the name of its row, of its start and end textboxes and of its
/// Measure button, the command Measure runs, and where its start time is among the times.
struct Part {
    name: &'static str,
    start: &'static str,
    end: &'static str,
    measure: &'static str,
    command: &'static str,
    at: usize,
}

/// The foreground and the background.
const PARTS: [Part; 2] = [
    Part {
        name: "Foreground",
        start: "Foreground start",
        end: "Foreground end",
        measure: "Measure foreground",
        command: "analyze.contrast-foreground",
        at: 0,
    },
    Part {
        name: "Background",
        start: "Background start",
        end: "Background end",
        measure: "Measure background",
        command: "analyze.contrast-background",
        at: 2,
    },
];

/// Measures `start`..`end` (else selection) into `part`.
fn keep(
    project: &mut Project,
    args: &Json,
    part: fn(&mut Contrast) -> &mut Option<Measured>,
) -> Result<Json, String> {
    let selection = (project.selection.start, project.selection.end);
    let time = |arg, otherwise| args.get(arg).and_then(Json::as_f64).unwrap_or(otherwise);
    let span = (time("start", selection.0), time("end", selection.1));
    *part(&mut project.effects.contrast) = Some(measure(project, span)?);
    Ok(project.effects.contrast.result())
}

/// RMS of selected (else all) audio tracks.
fn measure(project: &Project, (start, end): (f64, f64)) -> Result<Measured, String> {
    let audio = project.tracks.iter().filter(|track| track.labels.is_none());
    let mut tracks: Vec<_> = audio.clone().filter(|track| track.selected).collect();
    if tracks.is_empty() {
        tracks = audio.collect();
    }
    if tracks.is_empty() {
        return Err("Please select an audio track.".into());
    }
    if start > end {
        return Err("Start time after end time! Please enter reasonable times.".into());
    }
    let clips = tracks.iter().flat_map(|track| &track.clips);
    let first = clips.map(|clip| clip.start).fold(f64::INFINITY, f64::min);
    let last = tracks.iter().map(|track| track.end()).fold(0.0, f64::max);
    let span = (start.max(first), end.min(last));
    if span.1 <= span.0 {
        return Err("Nothing to measure. Please select a section of a track.".into());
    }
    let audio = tracks.iter().flat_map(|track| selected_audio(track, span));
    let audio: Vec<_> = audio.collect();
    let samples = audio.iter().map(Vec::len).sum::<usize>().max(1) as f64;
    let squares: f64 = audio.iter().flatten().map(|&s| f64::from(s).powi(2)).sum();
    let level = 10.0 * (squares / samples).log10();
    let (start, end) = span;
    Ok(Measured { start, end, level })
}

/// Open window: start/end texts.
pub struct ContrastWindow {
    times: [String; 4],
}

impl Default for ContrastWindow {
    fn default() -> Self {
        let times = [0.0; 4].map(format_time);
        ContrastWindow { times }
    }
}

impl ContrastWindow {
    /// Queues commands; false once closed.
    pub fn show(&mut self, ui: &Ui, project: &Project, requests: &mut Vec<Request>) -> bool {
        let title = t("Contrast Analysis");
        let open = beside(ui, &title, |ui| self.contents(ui, project, requests));
        if !open {
            files::give_up(EXPORT);
        }
        open
    }

    /// True on Close.
    fn contents(&mut self, ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) -> bool {
        let contrast = &project.effects.contrast;
        ui::form(ui, &t("Contrast parts"), |form| {
            for (part, measured) in PARTS.iter().zip([contrast.foreground, contrast.background]) {
                let row = form.row(&translate(part.name), |ui| {
                    let measure = self.part(ui, part, project.selection);
                    ui.label(level(measured));
                    measure
                });
                requests.extend(row);
            }
        });
        ui::status(ui, &t("Contrast result"), &result_text(contrast));
        ui.horizontal(|ui| {
            if ui::button(ui, &t("Export")).clicked() {
                let ask = Ask::new(t("Export Contrast Result"));
                files::ask(EXPORT, files::save(&ask.named("contrast.txt")));
            }
            let options = Json::object([("format", "contrast".into())]);
            requests.extend(export(EXPORT, options));
            if ui::button(ui, &t("Reset")).clicked() {
                requests.push(("analyze.contrast-reset", Json::Null));
            }
            ui::button(ui, &t("Close")).clicked()
        })
        .inner
    }

    /// The part's start and end textboxes and its Measure button, which first copies in a
    /// `selection` of some length; the command Measure asks for.
    fn part(&mut self, ui: &mut Ui, part: &Part, selection: Selection) -> Option<Request> {
        let at = part.at;
        for (index, name) in [(at, part.start), (at + 1, part.end)] {
            let field = translate(name);
            let text = &mut self.times[index];
            ui::TextField::new(&field, text).width(TIME_WIDTH).show(ui);
        }
        let measure = translate(part.measure);
        if !ui::button(ui, &measure).clicked() {
            return None;
        }
        if selection.end > selection.start {
            self.times[at] = format_time(selection.start);
            self.times[at + 1] = format_time(selection.end);
        }
        let time = |text: &str| parse_time(text).map_or(Json::Null, Json::Number);
        let (start, end) = (time(&self.times[at]), time(&self.times[at + 1]));
        Some((part.command, Json::object([("start", start), ("end", end)])))
    }
}

/// What a part's row says of its level once `measured`.
fn level(measured: Option<Measured>) -> String {
    match measured.map(|measured| measured.level) {
        Some(level) if level.is_finite() => {
            let level = format!("{level:.1}");
            t_with("Average RMS {level} dB", &[("level", &level)])
        }
        Some(_) => t("Average RMS zero"),
        None => t("Not measured"),
    }
}

/// What Contrast result reads: once both parts are measured, the difference between them and
/// whether it passes WCAG 2.
fn result_text(contrast: &Contrast) -> String {
    let passes = contrast.result().get("passes") == Some(&Json::Bool(true));
    match (
        contrast.difference(),
        contrast.foreground.zip(contrast.background),
    ) {
        (Some(difference), _) => difference_text(difference, passes),
        (None, Some(_)) => t("The difference cannot be found where the audio is silent"),
        (None, None) => t("Measure the foreground and the background"),
    }
}

/// What Contrast result reads of a `difference` in dB, which WCAG 2 `passes` or not.
fn difference_text(difference: f64, passes: bool) -> String {
    let difference = format!("{difference:.1}");
    let values: [(&str, &dyn Display); 1] = [("difference", &difference)];
    match passes {
        true => t_with(
            "Average RMS difference {difference} dB, passes WCAG 2",
            &values,
        ),
        false => t_with(
            "Average RMS difference {difference} dB, does not pass WCAG 2, which needs 20 dB",
            &values,
        ),
    }
}

/// Shows the window `title` beside the main window; false once its close button, Escape or
/// `contents` reporting Close closes it.
pub(super) fn beside(ui: &Ui, title: &str, contents: impl FnOnce(&mut Ui) -> bool) -> bool {
    let mut open = true;
    let closed = ui::window(ui.ctx(), title, &mut open, contents);
    open && closed != Some(true)
}

/// Saves with `options` to the file named in the dialog kept under `name`, once it is.
pub(super) fn export(name: &str, options: Json) -> Option<Request> {
    let path = Json::from(picked_file(name)?.to_string_lossy().as_ref());
    Some(("save", Json::object([("path", path), ("options", options)])))
}
