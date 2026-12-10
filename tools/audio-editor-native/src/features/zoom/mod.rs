//! Zooming and scrolling the timeline, and sizing the tracks (audio.zoom).
//! Also bars/beats (audio.beats) and keeping the play head in view (audio.play-view).

mod beats;
#[cfg(test)]
mod tests;
mod toolbar;

use crate::model::session::{Command, Request};
use crate::model::{project::Project, view::TOOLBARS, view::bits, view::first_use_toolbars};
use crate::shared::json::{Json, switched};
use crate::shared::text::translate;
use eframe::egui::Ui;

pub use beats::{BEATS_COMMANDS, time_signature_toolbar, timeline_menu};
use openware_native::text::{t, t_with};
use openware_native::ui;
pub use toolbar::{collapse_button, edit_toolbar, wheel};

pub const COMMANDS: [Command; 17] = [
    Command::new("view.zoom-in", zoom_in),
    Command::new("view.zoom-normal", zoom_normal),
    Command::new("view.zoom-out", zoom_out),
    Command::new("view.zoom-selection", zoom_selection),
    Command::new("view.zoom-toggle", zoom_toggle),
    Command::new("view.zoom-about", zoom_about),
    Command::new("view.fit-width", fit_width),
    Command::new("view.fit-height", fit_height),
    Command::new("view.collapse-all", collapse_all),
    Command::new("view.expand-all", expand_all),
    Command::new("track.collapse", track_collapse),
    Command::new("transport.continuous-scrolling", continuous_scrolling),
    Command::new("view.skip-to-selection-start", skip_to_start),
    Command::new("view.skip-to-selection-end", skip_to_end),
    Command::new("view.toolbar", toolbar),
    Command::new("view.reset-toolbars", reset_toolbars),
    Command::new("view.extra-menus", extra_menus),
];

/// The setting of Preferences that View > Extra Menus switches.
const EXTRA_MENUS: &str = "showExtraMenus";

/// The default zoom, Zoom Default, in pixels per second.
const NORMAL: f64 = 44100.0 / 512.0;

/// Shows `seconds` across the track area around the selection's start or the cursor while it is
/// in view, else around the middle of the view.
fn zoom_to(project: &mut Project, seconds: f64) {
    let (view, at) = (&mut project.view, project.selection.start);
    let shown = (view.start..=view.end).contains(&at);
    let time = if shown {
        at
    } else {
        (view.start + view.end) / 2.0
    };
    view.show(seconds, time, 0.5);
}

/// Halves the time shown, keeping the cursor or the selection's start in view.
fn zoom_in(project: &mut Project, _: &Json) -> Result<Json, String> {
    zoom_to(project, (project.view.end - project.view.start) / 2.0);
    Ok(Json::Null)
}

/// Returns to the default zoom.
fn zoom_normal(project: &mut Project, _: &Json) -> Result<Json, String> {
    zoom_to(project, project.view.width / NORMAL);
    Ok(Json::Null)
}

/// Doubles the time shown, about the middle of the view.
fn zoom_out(project: &mut Project, _: &Json) -> Result<Json, String> {
    let view = &mut project.view;
    let (seconds, middle) = (view.end - view.start, (view.start + view.end) / 2.0);
    view.show(seconds * 2.0, middle, 0.5);
    Ok(Json::Null)
}

/// Fits the selected time to the track area's width.
fn zoom_selection(project: &mut Project, _: &Json) -> Result<Json, String> {
    let (start, end) = (project.selection.start, project.selection.end);
    if end > start {
        project.view.show(end - start, start, 0.0);
    }
    Ok(Json::Null)
}

/// Switches between the Zoom Toggle presets of Preferences: to the second while the first shows,
/// else to the first.
fn zoom_toggle(project: &mut Project, _: &Json) -> Result<Json, String> {
    let view = project.view;
    let zoom = view.width / (view.end - view.start);
    let preset = |key| preset_zoom(project.preferences.text(key), project.rate);
    let first = preset("zoomTogglePreset1");
    let next = match (zoom / first - 1.0).abs() < 1e-3 {
        true => preset("zoomTogglePreset2"),
        false => first,
    };
    zoom_to(project, view.width / next);
    Ok(Json::Null)
}

/// The zoom of the Zoom Toggle preset `preset`, in pixels per second, at the project rate `rate`.
fn preset_zoom(preset: &str, rate: u32) -> f64 {
    let rate = f64::from(rate);
    match preset {
        "minutes" => 5.0 / 60.0,
        "seconds" => 5.0,
        "fifths" => 25.0,
        "tenths" => 50.0,
        "twentieths" => 100.0,
        "fiftieths" => 250.0,
        "hundredths" => 500.0,
        "five-hundredths" => 2500.0,
        "milliseconds" => 5000.0,
        "samples" => rate,
        "four-pixels-per-sample" => 4.0 * rate,
        _ => NORMAL,
    }
}

/// Zooms about `time`, keeping it at the same place across the track area, in by half for each
/// of `steps` and out by double for each negative one, as Ctrl and the mouse wheel do.
fn zoom_about(project: &mut Project, args: &Json) -> Result<Json, String> {
    let number = |name| args.get(name).and_then(Json::as_f64);
    let time = number("time").ok_or("Zooming about a time needs the time.")?;
    let steps = number("steps").unwrap_or(1.0);
    let view = &mut project.view;
    let seconds = view.end - view.start;
    let share = (time - view.start) / seconds;
    view.show(seconds / 2f64.powf(steps), time, share);
    Ok(Json::Null)
}

/// Fits the whole project to the track area's width.
fn fit_width(project: &mut Project, _: &Json) -> Result<Json, String> {
    let end = project.end();
    if end > 0.0 {
        project.view.show(end, 0.0, 0.0);
    }
    Ok(Json::Null)
}

/// Expands every track and sizes them alike to fill the track area's height.
fn fit_height(project: &mut Project, _: &Json) -> Result<Json, String> {
    let height = project.view.height / project.tracks.len().max(1) as f64;
    for track in &mut project.tracks {
        (track.height, track.collapsed) = (height.max(56.0), false);
    }
    Ok(Json::Null)
}

/// Collapses every track to a thin row.
fn collapse_all(project: &mut Project, _: &Json) -> Result<Json, String> {
    project
        .tracks
        .iter_mut()
        .for_each(|track| track.collapsed = true);
    Ok(Json::Null)
}

/// Expands every collapsed track to its former height.
fn expand_all(project: &mut Project, _: &Json) -> Result<Json, String> {
    project
        .tracks
        .iter_mut()
        .for_each(|track| track.collapsed = false);
    Ok(Json::Null)
}

/// Collapses the track at `track`, or expands it, as `on` says; without `on`, flips it.
fn track_collapse(project: &mut Project, args: &Json) -> Result<Json, String> {
    let at = args.get("track").and_then(Json::as_index);
    let track = at.and_then(|at| project.tracks.get_mut(at));
    let track = track.ok_or("There is no such track.")?;
    track.collapsed = match args.get("on") {
        Some(Json::Bool(on)) => *on,
        _ => !track.collapsed,
    };
    Ok(Json::Null)
}

/// Sets or flips Continuous scrolling.
fn continuous_scrolling(project: &mut Project, args: &Json) -> Result<Json, String> {
    let transport = &mut project.transport;
    transport.continuous = switched(args, transport.continuous);
    Ok(Json::Null)
}

fn skip_to_start(project: &mut Project, _: &Json) -> Result<Json, String> {
    reveal(project, project.selection.start)
}

fn skip_to_end(project: &mut Project, _: &Json) -> Result<Json, String> {
    reveal(project, project.selection.end)
}

/// Centres `time` if out of view, keeping the zoom.
fn reveal(project: &mut Project, time: f64) -> Result<Json, String> {
    let view = &mut project.view;
    if !(view.start..=view.end).contains(&time) {
        view.show(view.end - view.start, time, 0.5);
    }
    Ok(Json::Null)
}

/// Transport > Transport Options menu.
pub fn transport_options_menu(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    let on = project.transport.continuous;
    if ui::check_item(ui, &t("Continuous scrolling"), on, None).clicked() {
        let args = Json::object([("on", Json::Bool(!on))]);
        requests.push(("transport.continuous-scrolling", args));
    }
}

/// Shows or hides a toolbar (its View > Toolbars item).
fn toolbar(project: &mut Project, args: &Json) -> Result<Json, String> {
    let name = args
        .get("toolbar")
        .and_then(Json::as_str)
        .unwrap_or_default();
    if !TOOLBARS.iter().any(|(toolbar, _)| *toolbar == name) {
        return Err(format!("There is no {name} toolbar."));
    }
    let view = &mut project.view;
    let toolbars = view.toolbars & !bits([name]);
    let shown = switched(args, view.shows(name));
    view.show_toolbars(toolbars | if shown { bits([name]) } else { 0 });
    Ok(Json::Null)
}

/// Shows the default toolbars (Reset Toolbars).
fn reset_toolbars(project: &mut Project, _: &Json) -> Result<Json, String> {
    project.view.show_toolbars(first_use_toolbars());
    Ok(Json::Null)
}

/// Shows or hides the Extra menu (View > Extra Menus).
fn extra_menus(project: &mut Project, args: &Json) -> Result<Json, String> {
    let on = switched(args, project.preferences.checked(EXTRA_MENUS));
    let change = Json::object([(EXTRA_MENUS, Json::Bool(on))]);
    project.preferences.change(&change)?;
    Ok(Json::Null)
}

/// View > Toolbars: Reset Toolbars, a toolbar item each (checked if shown), Extra Menus.
pub fn toolbars_menu(ui: &mut Ui, project: &Project, requests: &mut Vec<Request>) {
    ui::submenu(ui, &t("Toolbars"), |ui| {
        if ui::menu_item(ui, &t("Reset Toolbars"), None).clicked() {
            requests.push(("view.reset-toolbars", Json::Null));
        }
        for (name, _) in TOOLBARS {
            let shown = translate(name);
            let item = ui::check_item(
                ui,
                &t_with("{name} Toolbar", &[("name", &shown)]),
                project.view.shows(name),
                None,
            );
            if item.clicked() {
                requests.push(("view.toolbar", Json::object([("toolbar", name.into())])));
            }
        }
    });
    if ui::check_item(
        ui,
        &t("Extra Menus"),
        project.preferences.checked(EXTRA_MENUS),
        None,
    )
    .clicked()
    {
        requests.push(("view.extra-menus", Json::Null));
    }
}
