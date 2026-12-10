//! Bars-and-beats timeline (audio.beats), Time Signature toolbar.

use crate::model::{grid::BEAT_NOTES, project::Project, session::Command, session::Request};
use crate::shared::json::Json::{self, Number};
use crate::shared::text::translate;
use eframe::egui::Ui;
use openware_native::text::t;
use openware_native::ui;
use std::ops::RangeInclusive;

pub const BEATS_COMMANDS: [Command; 3] = [
    Command::new("view.timeline", timeline),
    Command::new("project.tempo", tempo),
    Command::new("project.time-signature", time_signature),
];

/// (view.timeline arg, menu item).
const FORMATS: [(&str, &str); 2] = [
    ("seconds", "Minutes and Seconds"),
    ("beats", "Beats and Measures"),
];

const TEMPOS: RangeInclusive<f64> = 1.0..=999.0;
const UPPERS: RangeInclusive<f64> = 1.0..=128.0;

fn timeline(project: &mut Project, args: &Json) -> Result<Json, String> {
    let format = args.get("format").and_then(Json::as_str).unwrap_or("");
    let known = FORMATS.iter().find(|(id, _)| *id == format);
    let unknown = || format!("{format} is not a format of the Timeline.");
    project.grid.timeline = known.ok_or_else(unknown)?.0;
    Ok(Json::Null)
}

fn tempo(project: &mut Project, args: &Json) -> Result<Json, String> {
    let tempo = args.get("tempo").and_then(Json::as_f64);
    let tempo = tempo.filter(|tempo| TEMPOS.contains(tempo));
    project.grid.tempo = tempo.ok_or("The tempo is from 1 to 999 beats per minute.")?;
    project.modified = true;
    Ok(Json::Null)
}

/// Sets `upper`/`lower`; omitted parts stay.
fn time_signature(project: &mut Project, args: &Json) -> Result<Json, String> {
    let grid = &project.grid;
    let upper = part(args, "upper", grid.upper, |x| UPPERS.contains(&(x as f64)))?;
    let lower = part(args, "lower", grid.lower, |x| BEAT_NOTES.contains(&x))?;
    (project.grid.upper, project.grid.lower) = (upper, lower);
    project.modified = true;
    Ok(Json::Null)
}

/// `kept` if omitted; errs unless `allowed`.
fn part(args: &Json, name: &str, kept: u32, allowed: impl Fn(u32) -> bool) -> Result<u32, String> {
    match args.get(name) {
        None | Some(Json::Null) => Ok(kept),
        Some(value) => value
            .as_index()
            .and_then(|part| u32::try_from(part).ok())
            .filter(|part| allowed(*part))
            .ok_or_else(|| format!("The time signature's {name} cannot be {value}.")),
    }
}

/// View > Timeline; queues the pick's command.
pub fn timeline_menu(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    for (format, name) in FORMATS {
        if ui::radio_item(ui, &translate(name), project.grid.timeline == format).clicked() {
            let args = Json::object([("format", format.into())]);
            requests.push(("view.timeline", args));
        }
    }
}

/// Tempo/upper spinbuttons, lower combobox; returns a change.
pub fn time_signature_toolbar(ui: &mut Ui, project: &Project) -> Option<Request> {
    let grid = &project.grid;
    let tempo_label = t("Tempo");
    ui.label(&tempo_label);
    let tempo = spin_button(ui, &tempo_label, grid.tempo, TEMPOS);
    let tempo = tempo.map(|x| ("project.tempo", Json::object([("tempo", Number(x))])));
    let upper = spin_button(ui, &t("Time signature upper"), grid.upper.into(), UPPERS);
    let upper = upper.map(|x| ("upper", x.round()));
    ui.label("/");
    let notes = BEAT_NOTES.map(|note| note.to_string());
    let names = notes.each_ref().map(String::as_str);
    let at = BEAT_NOTES.iter().position(|note| *note == grid.lower);
    let lower = ui::dropdown(ui, &t("Time signature lower"), &names, at.unwrap_or(1));
    let lower = lower.map(|i| ("lower", f64::from(BEAT_NOTES[i])));
    let signature = upper.or(lower).map(|(name, value)| {
        let args = Json::object([(name, Number(value))]);
        ("project.time-signature", args)
    });
    tempo.or(signature)
}

/// The spinbutton `name` showing `value` within `range`; the value typed or stepped to, if it
/// changed.
fn spin_button(ui: &mut Ui, name: &str, value: f64, range: RangeInclusive<f64>) -> Option<f64> {
    let mut changed = value;
    ui::Number::new(name, &mut changed, range).show(ui);
    (changed != value).then_some(changed)
}
