//! Multi-view's divider between a track's waveform above and its spectrogram below, which
//! dragging moves and a double-click puts back in the middle.

use crate::model::spectrogram::MULTI_VIEW_SPLIT;
use eframe::egui::{CursorIcon, Id, Rect, Sense, Ui};
use openware_native::ui;

/// Half the height of the divider.
const HALF_HEIGHT: &str = "space-1";
/// The color of the divider's line.
const LINE_COLOR: &str = "border";

/// The fewest and most of the height the waveform takes, so that neither part disappears.
const SPLITS: (f32, f32) = (0.1, 0.9);

/// Where the track at `index` keeps the share of its audio's height its waveform takes.
fn split_id(index: usize) -> Id {
    Id::unique(("multi-view divider", index))
}

/// The divider's place over `rect`, the audio of the track at `index` in Multi-view: a strip
/// across it at the share of its height the waveform takes.
fn divider(ui: &Ui, rect: Rect, index: usize) -> Rect {
    let middle = MULTI_VIEW_SPLIT as f32;
    let kept = ui.data(|data| data.get_temp::<f32>(split_id(index)));
    let y = rect.top() + rect.height() * kept.unwrap_or(middle);
    let half = ui::size(HALF_HEIGHT);
    rect.with_min_y(y - half).with_max_y(y + half)
}

/// The parts of `rect`, the audio of the track at `index` in Multi-view, top first: the waveform
/// above the divider and the spectrogram below it.
pub fn multi_view_parts(ui: &Ui, rect: Rect, index: usize) -> [Rect; 2] {
    let divider = divider(ui, rect, index);
    [
        rect.with_max_y(divider.top()),
        rect.with_min_y(divider.bottom()),
    ]
}

/// The divider between the parts of `rect`, the audio of the track at `index` in Multi-view,
/// over the parts, which come first: dragging it moves it and a double-click centres it.
pub fn multi_view_divider(ui: &Ui, rect: Rect, index: usize) {
    let divider = divider(ui, rect, index);
    let response = ui.interact(divider, split_id(index), Sense::CLICK | Sense::DRAG);
    if response.hovered() || response.dragged() {
        ui.ctx().set_cursor_icon(CursorIcon::ResizeVertical);
    }
    let pointer = response
        .interact_pointer_pos()
        .filter(|_| response.dragged());
    let share = |y: f32| ((y - rect.top()) / rect.height()).clamp(SPLITS.0, SPLITS.1);
    let dragged = pointer.map(|at| share(at.y));
    let centred = response.double_clicked().then_some(MULTI_VIEW_SPLIT as f32);
    if let Some(split) = dragged.or(centred) {
        ui.data_mut(|data| data.insert_temp(split_id(index), split));
    }
    let line = [divider.left_center(), divider.right_center()];
    ui.painter()
        .line_segment(line, (1.0, ui::color(ui, LINE_COLOR)));
}
