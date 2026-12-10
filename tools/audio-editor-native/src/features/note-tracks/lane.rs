//! A note track's content: its notes as bars against a piano keyboard on the left, exposed as the
//! list Notes with an item per note, such as C4, 0.000 to 0.500 s.

use crate::model::note::{HIGHEST_PITCH, Note, pitch_name};
use crate::model::project::Project;
use crate::model::view::View;
use crate::shared::part::{part, sensing_part};
use eframe::egui::{Align2, Rect, Response, Sense, TextStyle, Ui, accesskit::Role, pos2};
use openware_native::text::{t, t_with};
use openware_native::ui;
use std::ops::RangeInclusive;

/// The fewest semitones the keyboard shows: an octave.
const FEWEST_KEYS: u8 = 12;

/// The color of a note's bar.
const NOTE_COLOR: &str = "accent";
/// The colors of a black key and of a white key.
const BLACK_KEY_COLOR: &str = "surface-sunken";
const WHITE_KEY_COLOR: &str = "surface-raised";
/// The gap between a C's name and the right of its key.
const KEY_NAME_GAP: &str = "space-1";
/// The color of a C's name on its key.
const KEY_NAME_COLOR: &str = "text-muted";

/// The semitones of the black keys within an octave, from C.
const BLACK_KEYS: [u8; 5] = [1, 3, 6, 8, 10];

/// The notes and keyboard of the note track at `index` of `project`: the keyboard in the vertical
/// scale's column `keys` and the notes along `rect`; then `rect` with the pointer's response
/// there, which selects as on any track.
pub fn note_lane(
    ui: &mut Ui,
    [keys, rect]: [Rect; 2],
    project: &Project,
    index: usize,
) -> (Rect, Response) {
    let notes = project.tracks[index].notes.as_deref().unwrap_or_default();
    let pitches = shown_pitches(notes);
    let keyboard = Keyboard { rect, pitches };
    keyboard.paint_keys(ui, keys);
    let list_name = t("Notes");
    let mut list = sensing_part(
        ui,
        rect,
        (Role::List, &list_name),
        Sense::CLICK | Sense::DRAG,
    );
    for note in notes {
        let bar = keyboard.bar(note, &project.view);
        if bar.intersects(rect) {
            part(
                &mut list,
                bar.intersect(rect),
                Role::ListItem,
                &note_name(note),
            );
            list.painter()
                .rect_filled(bar.intersect(rect), 0.0, ui::color(ui, NOTE_COLOR));
        }
    }
    (rect, list.response())
}

/// How the list Notes names `note`: its pitch's name and its span, such as C4, 0.000 to 0.500 s.
fn note_name(note: &Note) -> String {
    let [start, end] = [note.start, note.end].map(|time| format!("{time:.3}"));
    let pitch = note.name();
    t_with(
        "{name}, {start} to {end} s",
        &[("name", &pitch), ("start", &start), ("end", &end)],
    )
}

/// The pitches the keyboard shows for `notes`: from a key below the lowest to a key above the
/// highest, at least an octave, and middle C's octave while there are none.
fn shown_pitches(notes: &[Note]) -> RangeInclusive<u8> {
    let pitches = notes.iter().map(|note| note.pitch);
    let low = pitches.clone().min().unwrap_or(60).saturating_sub(1);
    let high = pitches
        .max()
        .unwrap_or(71)
        .saturating_add(1)
        .min(HIGHEST_PITCH);
    let high = high
        .max(low.saturating_add(FEWEST_KEYS - 1))
        .min(HIGHEST_PITCH);
    low..=high
}

/// Where each pitch lies across a note track's `rect`: a row each, the lowest at the bottom.
struct Keyboard {
    rect: Rect,
    pitches: RangeInclusive<u8>,
}

impl Keyboard {
    /// The height of a pitch's row.
    fn row_height(&self) -> f32 {
        let count = f32::from(self.pitches.end() - self.pitches.start() + 1);
        self.rect.height() / count
    }

    /// The top and bottom of `pitch`'s row.
    fn row(&self, pitch: u8) -> (f32, f32) {
        let below = f32::from(pitch.saturating_sub(*self.pitches.start()));
        let bottom = self.rect.bottom() - below * self.row_height();
        (bottom - self.row_height(), bottom)
    }

    /// The bar of `note` on its pitch's row, from its start to its end as `view` shows them.
    fn bar(&self, note: &Note, view: &View) -> Rect {
        let (top, bottom) = self.row(note.pitch);
        let [left, right] =
            [note.start, note.end].map(|time| self.rect.left() + view.x(time) as f32);
        Rect::from_min_max(pos2(left, top), pos2(right.max(left + 1.0), bottom))
    }

    /// The keys in the column `keys`, a row each, white keys raised and black ones sunken, with
    /// each C named where its row has room for the name.
    fn paint_keys(&self, ui: &Ui, keys: Rect) {
        let painter = ui.painter().with_clip_rect(keys);
        let font = TextStyle::Small.resolve(ui.style());
        let named = self.row_height() >= font.size;
        for pitch in self.pitches.clone() {
            let (top, bottom) = self.row(pitch);
            let key = keys.with_min_y(top).with_max_y(bottom);
            let black = BLACK_KEYS.contains(&(pitch % 12));
            let token = if black {
                BLACK_KEY_COLOR
            } else {
                WHITE_KEY_COLOR
            };
            painter.rect_filled(key, 0.0, ui::color(ui, token));
            if named && pitch % 12 == 0 {
                let at = pos2(key.right() - ui::size(KEY_NAME_GAP), key.center().y);
                let muted = ui::color(ui, KEY_NAME_COLOR);
                painter.text(
                    at,
                    Align2::RIGHT_CENTER,
                    pitch_name(pitch),
                    font.clone(),
                    muted,
                );
            }
        }
    }
}
