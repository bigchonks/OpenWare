//! The Software Update dialog: the installed version, what the last check found and what is new
//! since, the Update channel, Check Now, and Update and Restart with its Download progress bar.

use crate::model::session::{Request, Session};
use crate::model::tool::{NAME, TOOL};
use crate::model::updates::{Status, Updates};
use crate::shared::{json::Json, text::translate};
use eframe::egui::{ScrollArea, Ui, ViewportCommand};
use openware_native::clock::Duration;
use openware_native::text::{t, t_with};
use openware_native::ui::{self, Notice};
use openware_native::updates::{Change, Channel, Progress, Update, Updater};
use std::fmt::Display;

/// The channels the Update channel offers, in its order.
const CHANNELS: [(Channel, &str); 2] = [(Channel::Stable, "Stable"), (Channel::Preview, "Preview")];

/// The Software Update dialog: whether it is open, and the problem its alert shows.
#[derive(Default)]
pub struct SoftwareUpdate {
    pub open: bool,
    problem: Option<String>,
}

impl SoftwareUpdate {
    /// Opens the dialog, as Help > Check for Updates does with its check.
    pub fn open(&mut self) {
        (self.open, self.problem) = (true, None);
    }

    /// Takes up the result of the command of Software Update running as a task: a
    /// problem shows in the alert, and an installed update closes the window to start the new
    /// version, asking first about unsaved changes as closing it does.
    pub fn finish(&mut self, ui: &Ui, session: &mut Session) {
        if session.busy().is_some() {
            ui.ctx().request_repaint_after(Duration::from_millis(100));
        }
        match session.finish() {
            Some((_, Err(problem))) => self.problem = Some(problem),
            Some(("updates.install", Ok(_))) => ui.ctx().send_viewport_cmd(ViewportCommand::Close),
            _ => {}
        }
    }

    /// Shows the dialog over the main window while it is open; then the command one of its
    /// controls asks for, while `busy` names the command running as a task, if one is.
    /// Close and Escape close it.
    pub fn show(&mut self, ui: &Ui, updates: &Updates, busy: Option<&str>) -> Option<Request> {
        if !self.open {
            return None;
        }
        let shown = ui::dialog(ui.ctx(), &t("Software Update"), |ui| {
            self.contents(ui, updates, busy)
        });
        let closing = shown.dismissed;
        let (request, close) = shown.inner;
        self.open = !(close || closing);
        self.problem = self.problem.take().filter(|_| request.is_none());
        request
    }

    fn contents(
        &mut self,
        ui: &mut Ui,
        updates: &Updates,
        busy: Option<&str>,
    ) -> (Option<Request>, bool) {
        ui.label(format!(
            "{} {}",
            translate(NAME),
            openware_native::version()
        ));
        ui::status(ui, &t("Update status"), &status(updates, busy));
        if let Some(problem) = &self.problem {
            ui::notice(ui, Notice::Danger, "", &translate(problem));
        }
        let asked = ui.add_enabled_ui(busy.is_none(), |ui| channel_and_check(ui, updates));
        if updates.status == Status::Available {
            whats_new(ui, updates.changes());
        }
        if busy == Some("updates.install") {
            download(ui, updates);
        }
        let (install, close) = ui.horizontal(|ui| self.buttons(ui, updates, busy)).inner;
        (asked.inner.or(install), close)
    }

    /// Update and Restart, or Open Download Page in its place when the offered version cannot
    /// be installed in place, then Close; the command asked for, and whether Close was pressed.
    fn buttons(
        &mut self,
        ui: &mut Ui,
        updates: &Updates,
        busy: Option<&str>,
    ) -> (Option<Request>, bool) {
        let offered = updates.offered.as_ref();
        let page =
            offered.filter(|update| updates.status == Status::Available && !update.installable());
        let install = match page {
            Some(update) => {
                if ui::button(ui, &t("Open Download Page")).clicked() {
                    self.problem = open_page(update).err();
                }
                None
            }
            None => {
                let enabled = busy.is_none() && updates.can_install();
                let add = |ui: &mut Ui| ui::primary_button(ui, &t("Update and Restart"));
                let pressed = ui.add_enabled_ui(enabled, add).inner.clicked();
                pressed.then_some(("updates.install", Json::Null))
            }
        };
        (install, ui::button(ui, &t("Close")).clicked())
    }
}

/// What Update status reads, while `busy` names the command running as a task.
pub fn status(updates: &Updates, busy: Option<&str>) -> String {
    let version = updates
        .offered
        .as_ref()
        .map_or("", |update| update.version.as_str());
    let offered: [(&str, &dyn Display); 1] = [("version", &version)];
    match (busy, updates.status) {
        (Some("help.check-for-updates"), _) => t("Checking for updates."),
        (Some("updates.install"), _) => t_with("Downloading version {version}.", &offered),
        (_, Status::Unchecked) => t("Updates have not been checked yet."),
        (_, Status::Current) => up_to_date(),
        (_, Status::Available) => t_with("Version {version} is available.", &offered),
        (_, Status::Installed) => t_with(
            "Version {version} is installed. Restart to use it.",
            &offered,
        ),
    }
}

/// What Update status reads once the last check found this build the newest.
fn up_to_date() -> String {
    let name = translate(NAME);
    let version = openware_native::version();
    t_with(
        "{name} {version} is up to date.",
        &[("name", &name), ("version", &version)],
    )
}

/// The Update channel and Check Now; the command either asks for.
fn channel_and_check(ui: &mut Ui, updates: &Updates) -> Option<Request> {
    let names = CHANNELS.map(|(_, name)| translate(name));
    let names = names.each_ref().map(String::as_str);
    let chosen = CHANNELS
        .iter()
        .position(|(channel, _)| *channel == updates.channel);
    let picked = ui::form(ui, &t("Update settings"), |form| {
        form.dropdown(&t("Update channel"), &names, chosen.unwrap_or_default())
    });
    let channel = picked
        .and_then(|index| CHANNELS.get(index))
        .map(|(channel, _)| {
            let args = Json::object([("channel", channel.as_str().into())]);
            ("updates.channel", args)
        });
    let check = ui::button(ui, &t("Check Now")).clicked();
    channel.or(check.then_some(("help.check-for-updates", Json::Null)))
}

/// What's new: each version after this build's, newest first, with what it added and fixed.
fn whats_new(ui: &mut Ui, changes: &[Change]) {
    let title = t("What's new");
    ui::region(ui, &title, |ui| {
        ui.strong(&title);
        let area = ScrollArea::vertical().max_height(200.0);
        area.show(ui, |ui| {
            changes.iter().for_each(|change| version(ui, change))
        });
    });
}

/// What one version added under New and fixed under Fixed.
fn version(ui: &mut Ui, change: &Change) {
    ui.strong(t_with("Version {version}", &[("version", &change.version)]));
    let lists = [("New", &change.added), ("Fixed", &change.fixed)];
    for (heading, items) in lists.into_iter().filter(|(_, items)| !items.is_empty()) {
        ui.label(translate(heading));
        ui.indent(heading, |ui| {
            for item in items {
                ui.label(item);
            }
        });
    }
}

/// The Download progress bar while the offered version downloads.
fn download(ui: &mut Ui, updates: &Updates) {
    let size = updates.offered.as_ref().map_or(0, |update| update.size);
    let progress = updates.downloaded().unwrap_or(Progress {
        received: 0,
        total: size,
    });
    let fraction = progress.received as f32 / progress.total.max(1) as f32;
    let megabytes = |bytes: u64| bytes as f64 / 1e6;
    let (received, total) = (megabytes(progress.received), megabytes(progress.total));
    let (received, total) = (format!("{received:.1}"), format!("{total:.1}"));
    ui::progress(ui, &t("Download"), Some(fraction));
    let values: [(&str, &dyn Display); 2] = [("received", &received), ("total", &total)];
    ui::hint(ui, &t_with("{received} of {total} MB", &values));
}

/// Opens the editor's page on Openware's site, which has every download.
fn open_page(update: &Update) -> Result<(), String> {
    let opened = Updater::new(TOOL).open_page(update);
    opened.map_err(|problem| problem.to_string())
}

/// Starts the installed version in place of this one once Update and Restart has installed it,
/// as the window closes.
pub fn restart(updates: &Updates) {
    if updates.status != Status::Installed {
        return;
    }
    if let Err(problem) = Updater::new(TOOL).restart() {
        eprintln!("The new version could not be started: {problem}");
    }
}
