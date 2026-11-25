//! An app's tile: two letters of its name on a colour its project decides, as the website draws it.

use eframe::egui::{Align2, Color32, CornerRadius, FontId, Sense, Stroke, StrokeKind, Ui, vec2};

use super::paint;

/// A tile's background, letters and inner border. The website's
/// palette, in the same order, which a test keeps so.
pub const PALETTE: [[u32; 3]; 8] = [
    [0x062247, 0x88bafc, 0x236ac7],
    [0x1e0647, 0xb288fc, 0x5f23c7],
    [0x470633, 0xfb74d3, 0xa51d7c],
    [0x47060a, 0xfb747d, 0xa51d26],
    [0x472006, 0xfbaa74, 0xa5531d],
    [0x473806, 0xfbdc74, 0xa5851d],
    [0x06471e, 0x74fba6, 0x1da54f],
    [0x064742, 0x74fbf2, 0x1da59c],
];

/// A stable 32-bit FNV-1a hash, so a project keeps its tile colour on the website and here.
pub fn hash(text: &str) -> u32 {
    text.bytes().fold(0x811c_9dc5, |hash, byte| {
        (hash ^ u32::from(byte)).wrapping_mul(0x0100_0193)
    })
}

pub fn colours(project: &str) -> [u32; 3] {
    PALETTE[hash(project) as usize % PALETTE.len()]
}

/// Two letters for a tile: the first letters of the first two words, else the first two letters.
pub fn letters(name: &str) -> String {
    let words: Vec<Vec<char>> = name
        .split_whitespace()
        .map(|word| word.chars().filter(|c| c.is_alphanumeric()).collect())
        .filter(|word: &Vec<char>| !word.is_empty())
        .collect();
    let pair: Vec<char> = match words.as_slice() {
        [first, second, ..] => vec![first[0], second[0]],
        [only] => only.iter().copied().take(2).collect(),
        [] => Vec::new(),
    };
    let lead: String = pair
        .first()
        .map(|c| c.to_uppercase().collect())
        .unwrap_or_default();
    let tail: String = pair
        .get(1)
        .map(|c| c.to_lowercase().collect())
        .unwrap_or_default();
    format!("{lead}{tail}")
}

fn colour(rgb: u32) -> Color32 {
    let [_, r, g, b] = rgb.to_be_bytes();
    Color32::from_rgb(r, g, b)
}

/// The colours of an app's tile as the window paints with them: its background, its letters and
/// its border. An app's card is lit in them.
pub fn palette(project: &str) -> [Color32; 3] {
    colours(project).map(colour)
}

/// Draws the tile of the app `name` of `project`, `side` pixels square, over a soft light of its
/// own colour. It is decoration: the app's name is beside it.
pub fn show(ui: &mut Ui, name: &str, project: &str, side: f32) {
    let [background, ink, border] = palette(project);
    let (rect, _) = ui.allocate_exact_size(vec2(side, side), Sense::hover());
    let radius = CornerRadius::same((side / 3.6) as u8);
    let painter = ui.painter();
    paint::halo(painter, rect, radius, border);
    painter.rect_filled(rect, radius, background);
    painter.rect_stroke(rect, radius, Stroke::new(1.0, border), StrokeKind::Inside);
    let font = FontId::proportional(side * 0.42);
    painter.text(
        rect.center(),
        Align2::CENTER_CENTER,
        letters(name),
        font,
        ink,
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn letters_are_the_website_s() {
        for (name, expected) in [
            ("PDF toolkit", "Pt"),
            ("Example", "Ex"),
            ("image resizer pro", "Ir"),
            ("x", "X"),
            ("  notes  ", "No"),
            ("3D viewer", "3v"),
            ("Résumé builder", "Rb"),
            ("Sign-in helper", "Sh"),
            ("Notes (beta)", "Nb"),
            ("", ""),
            ("!!", ""),
        ] {
            assert_eq!(letters(name), expected, "{name}");
        }
    }

    #[test]
    fn a_project_has_the_colour_the_website_gives_it() {
        assert_eq!(hash(""), 0x811c_9dc5);
        assert_eq!(hash("a"), 0xe40c_292c);
        // Violet, green and orange, as the website's own test expects.
        assert_eq!(colours("example"), PALETTE[1]);
        assert_eq!(colours("pdf-toolkit"), PALETTE[6]);
        assert_eq!(colours("security-fixtures"), PALETTE[4]);
    }

    #[test]
    fn the_palette_is_the_website_s() {
        let file = concat!(env!("CARGO_MANIFEST_DIR"), "/../shell/src/tile-palette.ts");
        let source = std::fs::read_to_string(file).unwrap();
        let listed: Vec<u32> = source
            .split('#')
            .skip(1)
            .filter_map(|rest| u32::from_str_radix(rest.get(..6)?, 16).ok())
            .collect();
        assert_eq!(listed, PALETTE.concat());
    }
}
