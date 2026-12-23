//! Plot Spectrum (audio.plot-spectrum): the Frequency Analysis window.

use super::contrast::{beside, export};
use crate::model::spectrum::{ALGORITHMS, FUNCTIONS, SIZES, Settings, plot};
use crate::model::{project::Project, session::Request};
use crate::shared::text::translate;
use eframe::egui::{Align2, Pos2, Rect, Sense, Shape, Stroke, TextStyle, Ui, vec2};
use openware_native::files::{self, Ask};
use openware_native::{text::t, text::t_with, ui};
use std::fmt::Display;

/// The dialog Export opens, by the name it is kept under.
const EXPORT: &str = "spectrum.export";

/// Analyze menu item.
pub const NAME: &str = "Plot Spectrum";

/// Axis options; Log is default.
const AXES: [&str; 2] = ["Linear frequency", "Log frequency"];

const NOTES: [&str; 12] = [
    "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B",
];

/// dB shown below the peak.
const RANGE: f64 = 120.0;

/// The colour behind the graph.
const GRAPH_BACKGROUND: &str = "surface-sunken";
/// The colour of what the graph says while it has nothing to plot.
const NOTHING_PLOTTED: &str = "text-muted";
/// The colour of the grid lines across the graph.
const GRAPH_GRID: &str = "border";
/// The colour of the plotted line.
const GRAPH_LINE: &str = "accent";

/// Frequency Analysis window state.
pub struct FrequencyWindow {
    settings: Settings,
    axis: usize,
    grids: bool,
    plotted: Result<Vec<(f64, f64)>, String>,
}

impl FrequencyWindow {
    /// Opens plotting the selection.
    pub fn open(project: &Project) -> Self {
        let settings = Settings::default();
        let plotted = plot(project, settings);
        FrequencyWindow {
            settings,
            axis: 1,
            grids: true,
            plotted,
        }
    }

    /// Adds Export's save to `requests`; false once closed.
    pub fn show(&mut self, ui: &Ui, project: &Project, requests: &mut Vec<Request>) -> bool {
        let mut saved = None;
        let title = t("Frequency Analysis");
        let open = beside(ui, &title, |ui| self.contents(ui, project, &mut saved));
        requests.extend(saved);
        if !open {
            files::give_up(EXPORT);
        }
        open
    }

    /// Window body; true on Close.
    fn contents(&mut self, ui: &mut Ui, project: &Project, saved: &mut Option<Request>) -> bool {
        let pointed = self.graph(ui);
        self.readouts(ui, pointed);
        let changed = self.controls(ui);
        let buttons = ui.horizontal(|ui| {
            [t("Export"), t("Replot"), t("Close")].map(|name| ui::button(ui, &name).clicked())
        });
        let [exported, replotted, closed] = buttons.inner;
        if changed || exported || replotted {
            self.plotted = plot(project, self.settings);
        }
        if exported && self.plotted.is_ok() {
            let ask = Ask::new(t("Export Spectral Data As"));
            files::ask(EXPORT, files::save(&ask.named("spectrum.txt")));
        }
        *saved = export(EXPORT, self.settings.options());
        closed
    }

    /// Draws the plot; returns the hovered index.
    fn graph(&self, ui: &mut Ui) -> Option<usize> {
        let (rect, response) = ui.allocate_exact_size(vec2(560.0, 280.0), Sense::hover());
        let painter = ui.painter_at(rect);
        painter.rect_filled(rect, 0.0, ui::color(ui, GRAPH_BACKGROUND));
        let points = match &self.plotted {
            Ok(points) if !points.is_empty() => points,
            plotted => {
                let why = plotted.as_ref().err().map_or("", String::as_str);
                let (center, color) = (rect.center(), ui::color(ui, NOTHING_PLOTTED));
                let font = TextStyle::Body.resolve(ui.style());
                painter.text(center, Align2::CENTER_CENTER, translate(why), font, color);
                return None;
            }
        };
        if self.grids {
            let stroke = Stroke::new(1.0, ui::color(ui, GRAPH_GRID));
            for share in (1..10).map(|tenth| tenth as f32 / 10.0) {
                painter.vline(rect.left() + share * rect.width(), rect.y_range(), stroke);
                painter.hline(rect.x_range(), rect.top() + share * rect.height(), stroke);
            }
        }
        let placing = Placing::new(points, rect, self.axis == 1);
        let line = points.iter().map(|&point| placing.at(point)).collect();
        let stroke = Stroke::new(1.0, ui::color(ui, GRAPH_LINE));
        painter.add(Shape::line(line, stroke));
        let across = (response.hover_pos()?.x - rect.left()) / rect.width();
        let index = points.partition_point(|&(f, _)| placing.across(f) < across);
        Some(index.min(points.len() - 1))
    }

    fn readouts(&self, ui: &mut Ui, pointed: Option<usize>) {
        let points = self.plotted.as_deref().unwrap_or_default();
        let spectrum = self.settings.algorithm == 0;
        let unit = if spectrum { " dB" } else { "" };
        let peak = pointed.map(|at| climb(points, at));
        for (name, at) in [(t("Cursor"), pointed), (t("Peak"), peak)] {
            let point = at.and_then(|at| points.get(at));
            ui::status(ui, &name, &reading(&name, point, unit));
        }
    }

    /// True if a spectrum setting changed.
    fn controls(&mut self, ui: &mut Ui) -> bool {
        let before = self.settings;
        let choices: [(String, &[&str], &mut usize); 4] = [
            (t("Algorithm"), &ALGORITHMS, &mut self.settings.algorithm),
            (t("Size"), &SIZES, &mut self.settings.size),
            (t("Function"), &FUNCTIONS, &mut self.settings.function),
            (t("Axis"), &AXES, &mut self.axis),
        ];
        ui::form(ui, &t("Frequency analysis settings"), |form| {
            for (name, options, chosen) in choices {
                *chosen = dropdown(form, &name, options, *chosen);
            }
            form.checkbox(&t("Grids"), &mut self.grids);
        });
        self.settings != before
    }
}

/// What the readout `name` says of the `point` it reads, if there is one, with its level in
/// `unit`, such as Peak: 440 Hz (A4) = -12.0 dB.
fn reading(name: &str, point: Option<&(f64, f64)>, unit: &str) -> String {
    let Some(&(hz, level)) = point else {
        return t_with("{name}:", &[("name", &name)]);
    };
    let (frequency, level) = (format!("{hz:.0}"), format!("{level:.1}{unit}"));
    let values: [(&str, &dyn Display); 4] = [
        ("name", &name),
        ("frequency", &frequency),
        ("note", &note(hz)),
        ("level", &level),
    ];
    t_with("{name}: {frequency} Hz ({note}) = {level}", &values)
}

/// The dropdown `name` of `options`, each in the language the editor is shown in, showing the
/// option at `chosen`; the option chosen, else still `chosen`.
fn dropdown(form: &mut ui::Form, name: &str, options: &[&str], chosen: usize) -> usize {
    let shown: Vec<String> = options.iter().map(|option| translate(option)).collect();
    let shown: Vec<&str> = shown.iter().map(String::as_str).collect();
    form.dropdown(name, &shown, chosen).unwrap_or(chosen)
}

/// Maps points into the graph rect.
struct Placing {
    rect: Rect,
    log: bool,
    frequencies: (f64, f64),
    levels: (f64, f64),
}

impl Placing {
    /// Fits `points` to `rect`, showing at most RANGE dB.
    fn new(points: &[(f64, f64)], rect: Rect, log: bool) -> Self {
        let first = points.first().map_or(1.0, |p| p.0);
        let last = points.last().map_or(2.0, |p| p.0);
        let levels = points.iter().map(|p| p.1);
        let top = levels.clone().fold(f64::NEG_INFINITY, f64::max);
        let bottom = levels.fold(f64::INFINITY, f64::min).max(top - RANGE);
        Placing {
            rect,
            log,
            frequencies: (first, last),
            levels: (bottom, top),
        }
    }

    /// Width share of `frequency`.
    fn across(&self, frequency: f64) -> f32 {
        let (low, high) = self.frequencies;
        let share = match self.log {
            true => (frequency / low).ln() / (high / low).ln(),
            false => (frequency - low) / (high - low),
        };
        share as f32
    }

    fn at(&self, (frequency, level): (f64, f64)) -> Pos2 {
        let (bottom, top) = self.levels;
        let up = ((level - bottom) / (top - bottom).max(f64::EPSILON)) as f32;
        let rect = self.rect;
        rect.left_bottom() + vec2(self.across(frequency) * rect.width(), -up * rect.height())
    }
}

/// Climbs from `at` to its local peak.
fn climb(points: &[(f64, f64)], mut at: usize) -> usize {
    let level = |index: usize| points.get(index).map_or(f64::NEG_INFINITY, |p| p.1);
    loop {
        let mut steps = [Some(at + 1), at.checked_sub(1)].into_iter().flatten();
        let Some(next) = steps.find(|next| level(*next) > level(at)) else {
            return at;
        };
        at = next;
    }
}

/// Nearest note name, e.g. A4 for 440 Hz.
pub(super) fn note(frequency: f64) -> String {
    let key = (69.0 + 12.0 * (frequency / 440.0).log2()).round() as i64;
    let name = NOTES[key.rem_euclid(12) as usize];
    format!("{name}{}", key.div_euclid(12) - 1)
}
