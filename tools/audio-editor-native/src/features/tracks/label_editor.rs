//! Label Editor (audio.label-editor).

use crate::model::label_file::{self, extended_labels};
use crate::model::{label::Label, project::Project, session::Request};
use crate::shared::chosen_files::picked_file;
use crate::shared::text::translate;
use crate::shared::time::{format_time, parse_time};
use crate::shared::typed_text::TIME_WIDTH;
use crate::shared::{json::Json, json::set};
use eframe::egui::{Id, ScrollArea, Ui};
use openware_native::files::{self, Ask};
use openware_native::text::{t, t_with};
use openware_native::ui::{self, Choice};

/// The dialogs Import and Export open, by the names they are kept under.
const IMPORT: &str = "label-editor.import";
const EXPORT: &str = "label-editor.export";

/// Textbox columns after Track.
const COLUMNS: [&str; 5] = [
    "Label",
    "Start Time",
    "End Time",
    "Low Frequency",
    "High Frequency",
];

/// Track index and COLUMNS cells.
#[derive(Clone, Default)]
pub(super) struct Row {
    pub(super) track: usize,
    pub(super) cells: [String; 5],
}

/// Open editor state.
#[derive(Clone, Default)]
pub(super) struct Editing {
    pub(super) rows: Vec<Row>,
    pub(super) focused: usize,
    /// The track Import adds to, once its file is chosen.
    importing: usize,
}

fn editor_id() -> Id {
    Id::unique("Label Editor")
}

/// Opens the Label Editor.
pub fn start_label_editor(ui: &Ui, project: &Project) {
    ui.data_mut(|data| data.insert_temp(editor_id(), Editing::of(project)));
}

fn row(track: usize, label: &Label) -> Row {
    let [start, end] = [label.start, label.end].map(format_time);
    let cells = [label.text.clone(), start, end, String::new(), String::new()];
    Row { track, cells }
}

/// A row per (track, label), in time order.
fn sorted_rows(mut labels: Vec<(usize, Label)>) -> Vec<Row> {
    labels.sort_by(|(_, one), (_, other)| one.start.total_cmp(&other.start));
    labels.iter().map(|(at, label)| row(*at, label)).collect()
}

/// Bad times read as 0 s.
fn label_of(row: &Row) -> Label {
    let time = |cell: &String| parse_time(cell).unwrap_or_default();
    Label::new(&row.cells[0], (time(&row.cells[1]), time(&row.cells[2])))
}

/// Shows the editor; OK gives edit.label-editor.
pub fn label_editor(ui: &Ui, project: &Project) -> Option<Request> {
    let (id, mut open) = (editor_id(), true);
    let mut editing = ui.data(|data| data.get_temp::<Editing>(id))?;
    let shown = ui::window(ui.ctx(), &t("Label Editor"), &mut open, |ui| {
        editing.rows_ui(ui, project);
        editing.buttons(ui, project)
    });
    let pressed = shown.flatten();
    if open && pressed.is_none() {
        ui.data_mut(|data| data.insert_temp(id, editing));
        return None;
    }
    ui.data_mut(|data| data.remove::<Editing>(id));
    [IMPORT, EXPORT].into_iter().for_each(files::give_up);
    pressed.filter(|ok| *ok).map(|_| editing.kept())
}

impl Editing {
    /// One row per label, in time order.
    pub(super) fn of(project: &Project) -> Editing {
        let tracks = project.tracks.iter().enumerate();
        let labels =
            tracks.flat_map(|(at, t)| t.labels.iter().flatten().cloned().map(move |l| (at, l)));
        let rows = sorted_rows(labels.collect());
        Editing {
            rows,
            ..Editing::default()
        }
    }

    fn rows_ui(&mut self, ui: &mut Ui, project: &Project) {
        let tracks = project.tracks.iter().enumerate();
        let labelled = tracks.filter(|(_, track)| track.labels.is_some());
        let (tracks, names): (Vec<_>, Vec<_>) =
            labelled.map(|(at, t)| (at, t.name.as_str())).unzip();
        ScrollArea::vertical().max_height(360.0).show(ui, |ui| {
            for (index, row) in self.rows.iter_mut().enumerate() {
                let name = t_with("Label {number}", &[("number", &(index + 1))]);
                let cells = |ui: &mut Ui| ui.push_id(index, |ui| row.cells_ui(ui, &tracks, &names));
                let focused = ui::group(ui, &name, |ui| ui.horizontal(cells).inner.inner);
                if focused {
                    self.focused = index;
                }
            }
        });
    }

    /// Some(true) on OK, Some(false) on Cancel.
    fn buttons(&mut self, ui: &mut Ui, project: &Project) -> Option<bool> {
        let first = project.tracks.iter().position(|t| t.labels.is_some());
        let track = self.rows.get(self.focused).map(|row| row.track).or(first);
        ui.horizontal(|ui| {
            if button(ui, track.is_some(), &t("Insert")) {
                self.insert(track.unwrap_or_default());
            }
            if button(ui, !self.rows.is_empty(), &t("Delete")) {
                self.delete();
            }
            if button(ui, track.is_some(), &t("Import")) {
                self.importing = track.unwrap_or_default();
                let ask = Ask::new(t("Import Labels"));
                let ask = ask.kind(t("Label files"), &["txt", "srt", "vtt"]);
                files::ask(IMPORT, files::open(&ask));
            }
            if ui::button(ui, &t("Export")).clicked() {
                let ask = Ask::new(t("Export Labels")).named("labels.txt");
                files::ask(EXPORT, files::save(&ask));
            }
        });
        self.import();
        self.export(extended_labels(project));
        let choice = ui::dialog_buttons(ui, &t("OK"), true)?;
        Some(choice == Choice::Apply)
    }

    /// Inserts a `track` row after the focused one.
    pub(super) fn insert(&mut self, track: usize) {
        let at = (self.focused + 1).min(self.rows.len());
        let mut row = self.rows.get(self.focused).cloned().unwrap_or_default();
        row.track = track;
        row.cells[0].clear();
        self.rows.insert(at, row);
        self.focused = at;
    }

    /// Removes the focused row.
    pub(super) fn delete(&mut self) {
        if self.focused < self.rows.len() {
            self.rows.remove(self.focused);
        }
        self.focused = self.focused.min(self.rows.len().saturating_sub(1));
    }

    /// Imports the labels of the file chosen, once it is, onto its track, sorted.
    fn import(&mut self) {
        let Some(text) = picked_file(IMPORT).and_then(|path| files::read(path).ok()) else {
            return;
        };
        let track = self.importing;
        let read = label_file::read(&String::from_utf8_lossy(&text));
        let read = read.into_iter().map(|label| (track, label));
        let kept = self.rows.iter().map(|row| (row.track, label_of(row)));
        self.rows = sorted_rows(kept.chain(read).collect());
    }

    /// Exports to the file named, once it is: text, SubRip or WebVTT by extension; text in the
    /// extended style when `extended`.
    fn export(&self, extended: bool) {
        let Some(path) = picked_file(EXPORT) else {
            return;
        };
        let extension = path.extension().map(|e| e.to_string_lossy());
        let labels: Vec<_> = self.rows.iter().map(label_of).collect();
        let extension = extension.as_deref().unwrap_or("txt");
        let text = label_file::write(labels.iter(), extension, extended);
        let _ = files::write(path, text.as_bytes());
    }

    /// The edit.label-editor keeping the rows.
    pub(super) fn kept(&self) -> Request {
        let row = |row: &Row| {
            let mut label = label_of(row).to_json();
            set(&mut label, "track", Json::Number(row.track as f64));
            label
        };
        let rows = self.rows.iter().map(row).collect();
        ("edit.label-editor", Json::object([("labels", rows)]))
    }
}

fn button(ui: &mut Ui, enabled: bool, name: &str) -> bool {
    let add = |ui: &mut Ui| ui::button(ui, name).clicked();
    ui.add_enabled_ui(enabled, add).inner
}

impl Row {
    /// True if a textbox has focus.
    fn cells_ui(&mut self, ui: &mut Ui, tracks: &[usize], names: &[&str]) -> bool {
        let at = tracks.iter().position(|track| *track == self.track);
        let picked = ui::dropdown(ui, &t("Track"), names, at.unwrap_or_default());
        self.track = picked.map_or(self.track, |picked| tracks[picked]);
        let mut focused = false;
        for (cell, name) in self.cells.iter_mut().zip(COLUMNS) {
            // A label's text takes more room than a time or a frequency.
            let width = if name == "Label" { 160.0 } else { TIME_WIDTH };
            let label = translate(name);
            let edit = ui::TextField::new(&label, cell).width(width).show(ui);
            focused |= edit.has_focus();
        }
        focused
    }
}
