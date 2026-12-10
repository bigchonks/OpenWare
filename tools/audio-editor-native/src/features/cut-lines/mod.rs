//! Cut lines (audio.cut-lines): while Enable cut lines is checked, Cut leaves a thin marker where
//! it removed audio. Clicking the marker's button puts the audio back, and right-clicking it
//! removes the marker for good.

#[cfg(test)]
mod tests;

use crate::model::project::{Project, Track};
use crate::model::session::{Command, Request};
use crate::model::view::View;
use crate::shared::json::Json::{self, Number};
use eframe::egui::{Align, Layout, Rect, Ui, UiBuilder, pos2};
use openware_native::text::t_with;
use openware_native::{icons, ui};

/// The color of a cut line's marker.
const MARKER_COLOR: &str = "warning";
/// The size of a cut line's button, a small control's height.
const BUTTON_SIZE: &str = "control-height-small";

pub const COMMANDS: [Command; 2] = [
    Command::new("cut-line.restore", restore),
    Command::new("cut-line.remove", remove),
];

/// The index of the track `args` names and of the cut line on it that `line` names; the problem
/// when either is not a number of one there is.
fn chosen_line(project: &Project, args: &Json) -> Result<(usize, usize), String> {
    let index = |name: &str| {
        let number = args.get(name).and_then(Json::as_f64);
        number.filter(|at| at.fract() == 0.0 && *at >= 0.0)
    };
    let track = index("track").map(|at| at as usize);
    let track = track.filter(|at| *at < project.tracks.len());
    let track = track.ok_or("Choose a track by its index among the tracks.")?;
    let line = index("line").map(|at| at as usize);
    let line = line.filter(|at| *at < project.tracks[track].cut_lines.len());
    let line = line.ok_or("Choose a cut line by its index among the track's cut lines.")?;
    Ok((track, line))
}

/// Puts back the audio a cut line holds, where the cut removed it, and removes the line.
fn restore(project: &mut Project, args: &Json) -> Result<Json, String> {
    let (track, line) = chosen_line(project, args)?;
    project.tracks[track].restore_cut_line(line);
    let message = "Restored the audio a cut line held";
    project.push_step("Restore Cut Line", message.to_string());
    Ok(Json::Null)
}

/// Removes a cut line for good, keeping the cut.
fn remove(project: &mut Project, args: &Json) -> Result<Json, String> {
    let (track, line) = chosen_line(project, args)?;
    project.tracks[track].cut_lines.remove(line);
    project.push_step("Remove Cut Line", "Removed a cut line".to_string());
    Ok(Json::Null)
}

/// The cut lines of `track`, the track at `index`, over `audio`, its audio as `view` shows it: a
/// thin line where each is, with a button at its foot named after its time; then the command a
/// click (restore) or a right-click (remove) on a button asks for.
pub fn cut_line_markers(
    ui: &mut Ui,
    audio: Rect,
    (track, index): (&Track, usize),
    view: &View,
) -> Option<Request> {
    let mut chosen = None;
    for (line, cut) in track.cut_lines.iter().enumerate() {
        let x = audio.left() + view.x(cut.at) as f32;
        if !(audio.left()..=audio.right()).contains(&x) {
            continue;
        }
        let marker = [pos2(x, audio.top()), pos2(x, audio.bottom())];
        let painter = ui.painter().with_clip_rect(audio);
        painter.line_segment(marker, (1.0, ui::color(ui, MARKER_COLOR)));
        let time = format!("{:.3}", cut.at);
        let name = t_with("Cut line at {time} s", &[("time", &time)]);
        let args = Json::object([
            ("track", Number(index as f64)),
            ("line", Number(line as f64)),
        ]);
        let clicked = marker_button(ui, audio, x, &name);
        chosen = clicked.map(|command| (command, args)).or(chosen);
    }
    chosen
}

/// The button of the cut line at `x` across `audio`, centred on the line at its foot, below the
/// upper half of a clip's edge that a drag trims by, named `name`; the command a click or a
/// right-click on it asks for.
fn marker_button(ui: &mut Ui, audio: Rect, x: f32, name: &str) -> Option<&'static str> {
    let half = ui::size(BUTTON_SIZE) / 2.0;
    let from = audio.with_min_x(x - half);
    let place = UiBuilder::new()
        .max_rect(from)
        .layout(Layout::left_to_right(Align::Max));
    let mut marker = ui.new_child(place);
    marker.set_clip_rect(audio.intersect(ui.clip_rect()));
    let button = ui::small_icon_button(&mut marker, icons::UNFOLD_HORIZONTAL, name);
    if button.secondary_clicked() {
        return Some("cut-line.remove");
    }
    button.clicked().then_some("cut-line.restore")
}
