//! The Export Audio dialog: the file's name and folder, how it stores the audio, and the range of
//! the project it holds.

use super::{format_options::FormatOptions, multiple::Range};
use crate::model::project::Project;
use crate::model::session::Request;
use crate::shared::resample::RATES;
use crate::shared::{chosen_files::picked_file, json::Json, mix};
use eframe::egui::{Id, Ui};
use openware_native::files::{self, Ask};
use openware_native::text::{t, t_with};
use openware_native::ui::{self, Choice, Form};
use std::path::PathBuf;

/// What the person did with the Export Audio dialog this frame.
pub enum Outcome {
    /// Nothing that closes it.
    Open,
    Cancel,
    /// Export was pressed: the save to run.
    Export(Request),
}

/// Temp-data key for the Format and selection-range choice Extra > Export's items set.
const EXPORT_AS: &str = "Export as";

/// The dialog Browse opens, by the name it is kept under.
const BROWSE: &str = "export.folder";

/// Has the next Export Audio dialog pick `format`, and Current selection if `selection`.
pub fn export_as(ui: &Ui, chosen: (&'static str, bool)) {
    ui.data_mut(|data| data.insert_temp(Id::unique(EXPORT_AS), chosen));
}

/// The Export Audio dialog's settings while it is open.
pub struct ExportDialog {
    name: String,
    /// Where the file goes.
    pub folder: String,
    /// 0 for mono, 1 for stereo.
    channels: usize,
    /// The sample rates offered, the project's among them, and the index of the one chosen.
    rates: Vec<u32>,
    rate: usize,
    /// The format and its options.
    format: FormatOptions,
    range: Range,
    trim_blank: bool,
}

impl ExportDialog {
    /// The dialog as it opens on `project`, saving into `folder`, the last folder used, else into
    /// the Export folder of Preferences, or else into the Documents folder.
    pub fn new(project: &Project, folder: Option<&str>) -> ExportDialog {
        let mut rates = RATES.to_vec();
        if !rates.contains(&project.rate) {
            rates.push(project.rate);
            rates.sort_unstable();
        }
        let rate = rates.iter().position(|rate| *rate == project.rate);
        ExportDialog {
            name: format!("{}.wav", project.title()),
            folder: folder
                .or(project.preferences.folder("exportFolder"))
                .map_or_else(documents, str::to_string),
            channels: usize::from(mix::channels_needed(project.tracks.iter()) == 2),
            rate: rate.unwrap_or_default(),
            rates,
            format: FormatOptions::default(),
            range: Range::default(),
            trim_blank: false,
        }
    }

    /// Shows the dialog over the main window; Escape cancels it.
    pub fn show(&mut self, ui: &Ui) -> Outcome {
        let shown = ui::dialog(ui.ctx(), &t("Export Audio"), |ui| self.contents(ui));
        let outcome = match shown.dismissed {
            true => Outcome::Cancel,
            false => shown.inner,
        };
        if !matches!(outcome, Outcome::Open) {
            files::give_up(BROWSE);
        }
        outcome
    }

    fn contents(&mut self, ui: &mut Ui) -> Outcome {
        let format = self.format.id();
        let chosen = ui.data_mut(|data| data.remove_temp::<(&str, bool)>(Id::unique(EXPORT_AS)));
        if let Some((name, selection)) = chosen {
            self.format.choose(name);
            self.range.chosen = usize::from(selection);
        }
        ui::form(ui, &t("Export Audio settings"), |form| self.settings(form));
        if self.format.id() != format {
            self.rename_for_format();
        }
        ui::checkbox(
            ui,
            &t("Trim blank space before first clip"),
            &mut self.trim_blank,
        );
        if ui::button(ui, &t("Edit Metadata")).clicked() {
            super::metadata::start_editing_tags(ui.ctx());
        }
        match ui::dialog_buttons(ui, &t("Export"), true) {
            Some(Choice::Cancel) => Outcome::Cancel,
            Some(Choice::Apply) => Outcome::Export(self.request()),
            None => Outcome::Open,
        }
    }

    /// The settings, a row each, named by its label.
    fn settings(&mut self, form: &mut Form) {
        form.text(&t("File name"), &mut self.name);
        if files::HAS_FOLDERS {
            self.folder_row(form);
        }
        self.format.show(form);
        let channels = [t("Mono"), t("Stereo")];
        radios(form, &t("Channels"), &mut self.channels, &channels);
        let rates: Vec<String> = self.rates.iter().map(hertz).collect();
        choice(form, &t("Sample rate"), &rates, &mut self.rate);
        self.range.show(form);
    }

    /// Folder, with Browse beside it, which opens the system's folder dialog on the folder typed.
    fn folder_row(&mut self, form: &mut Form) {
        let folder = t("Folder");
        let browsed = form.row(&folder, |ui| {
            ui::text_field(ui, &folder, &mut self.folder);
            ui::button(ui, &t("Browse")).clicked()
        });
        if browsed {
            let ask = Ask::new(t("Choose a Folder")).starting_in(&self.folder);
            files::ask(BROWSE, files::folder(&ask));
        }
        if let Some(chosen) = picked_file(BROWSE) {
            self.folder = chosen.to_string_lossy().into_owned();
        }
    }

    /// Gives the file name the extension of the format chosen.
    fn rename_for_format(&mut self) {
        let stem = self
            .name
            .rsplit_once('.')
            .map_or(&*self.name, |(stem, _)| stem);
        self.name = format!("{stem}.{}", self.format.id());
    }

    /// The save that Export asks for, with the settings the dialog shows.
    pub(super) fn request(&self) -> Request {
        let mut path = PathBuf::from(&self.folder);
        if !self.range.multiple() {
            path.push(&self.name);
        }
        let options = [
            ("name", self.name.as_str().into()),
            ("range", self.range.name().into()),
            ("rate", Json::Number(f64::from(self.rates[self.rate]))),
            ("channels", Json::Number((1 + self.channels) as f64)),
            ("trimBlank", Json::Bool(self.trim_blank)),
        ];
        let options = options.into_iter().chain(self.format.options());
        let options = Json::object(options.chain(self.range.split()));
        let path = path.to_string_lossy();
        let args = Json::object([("path", path.as_ref().into()), ("options", options)]);
        ("save", args)
    }
}

/// A sample rate as Sample rate offers it, such as 44100 Hz.
fn hertz(rate: &u32) -> String {
    t_with("{rate} Hz", &[("rate", rate)])
}

/// A row of a combobox named `name` offering `options`, which sets `chosen` to the option chosen.
pub(super) fn choice(form: &mut Form, name: &str, options: &[String], chosen: &mut usize) {
    let options: Vec<&str> = options.iter().map(String::as_str).collect();
    *chosen = form.dropdown(name, &options, *chosen).unwrap_or(*chosen);
}

/// Radio buttons, one under another, one for each of `names`, the first after `label`, which set
/// `chosen` to the index of the one chosen.
pub(super) fn radios(form: &mut Form, label: &str, chosen: &mut usize, names: &[String]) {
    for (at, name) in names.iter().enumerate() {
        let label = if at == 0 { label } else { "" };
        if form.row(label, |ui| ui::radio(ui, name, *chosen == at).clicked()) {
            *chosen = at;
        }
    }
}

/// The Documents folder in the home folder, or without one the home folder itself.
fn documents() -> String {
    let home = files::home();
    let documents = home.join("Documents");
    let folder = if files::is_folder(&documents) {
        documents
    } else {
        home
    };
    folder.to_string_lossy().into_owned()
}
