//! An app's tile as an image: two letters of its name on a colour its project decides, as the
//! website and the Openware app draw it. It is the window's icon and the image of the app's entry in
//! the application menu.

use std::io;
use std::path::Path;

use egui::epaint::text::{FontDefinitions, Fonts, TextOptions};
use egui::{Color32, FontId};

/// A tile's background, letters and inner border: the website's palette, in the same order,
/// which a test keeps so.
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
/// The sizes an icon file for Windows holds.
const ICON_SIDES: [u32; 4] = [16, 32, 48, 256];
/// The side of the image a menu entry on Linux shows.
const IMAGE_SIDE: u32 = 256;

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

fn rgb(colour: u32) -> [u8; 3] {
    let [_, r, g, b] = colour.to_be_bytes();
    [r, g, b]
}

/// How far the centre of the pixel at `(x, y)` is outside a rounded square that fills a `side`
/// square, in pixels. Negative inside.
fn outside(x: u32, y: u32, side: f32, inset: f32, radius: f32) -> f32 {
    let half = side / 2.0 - inset;
    let radius = (radius - inset).max(0.0);
    let dx = ((x as f32 + 0.5) - side / 2.0).abs() - (half - radius);
    let dy = ((y as f32 + 0.5) - side / 2.0).abs() - (half - radius);
    dx.max(0.0).hypot(dy.max(0.0)) + dx.max(dy).min(0.0) - radius
}

fn mix(under: [u8; 3], over: [u8; 3], share: f32) -> [u8; 3] {
    let share = share.clamp(0.0, 1.0);
    [0, 1, 2]
        .map(|i| (f32::from(under[i]) * (1.0 - share) + f32::from(over[i]) * share).round() as u8)
}

/// The letters as rows of coverage values, `width` wide and `height` high: the ink alone, without
/// the space around it. The interface toolkit's text renderer draws them, in its own font.
fn written(text: &str, size: f32) -> (Vec<f32>, usize, usize) {
    let mut fonts = Fonts::new(TextOptions::default(), FontDefinitions::default());
    let font = FontId::proportional(size);
    let galley = {
        let mut view = fonts.with_pixels_per_point(1.0);
        // A letter the font does not have is left out: the tile is then its colour alone.
        let known: String = text.chars().filter(|c| view.has_glyph(&font, *c)).collect();
        view.layout_no_wrap(known, font, Color32::WHITE)
    };
    let atlas = fonts.image();
    let glyphs = galley.rows.iter().flat_map(|row| {
        let at = row.pos;
        row.row.glyphs.iter().map(move |glyph| (at, glyph))
    });
    // Each glyph's place in the row and its rectangle of the atlas.
    let placed: Vec<(i32, i32, [u16; 2], [u16; 2])> = glyphs
        .filter(|(_, glyph)| !glyph.uv_rect.is_nothing())
        .map(|(at, glyph)| {
            let corner = at + glyph.pos.to_vec2() + glyph.uv_rect.offset;
            let (min, max) = (glyph.uv_rect.min, glyph.uv_rect.max);
            (corner.x.round() as i32, corner.y.round() as i32, min, max)
        })
        .collect();
    let extent = |side: usize| {
        let ends = placed.iter().map(|(x, y, min, max)| {
            let start = [*x, *y][side];
            (start, start + i32::from(max[side] - min[side]))
        });
        ends.reduce(|all, each| (all.0.min(each.0), all.1.max(each.1)))
    };
    let (Some((left, right)), Some((top, bottom))) = (extent(0), extent(1)) else {
        return (Vec::new(), 0, 0);
    };
    let (width, height) = ((right - left) as usize, (bottom - top) as usize);
    let mut cover = vec![0.0f32; width * height];
    for (x, y, min, max) in &placed {
        for v in min[1]..max[1] {
            for u in min[0]..max[0] {
                let texel = atlas
                    .pixels
                    .get(usize::from(v) * atlas.size[0] + usize::from(u));
                let at_x = (x - left) as usize + usize::from(u - min[0]);
                let at_y = (y - top) as usize + usize::from(v - min[1]);
                if let (Some(texel), Some(place)) = (texel, cover.get_mut(at_y * width + at_x)) {
                    *place = place.max(f32::from(texel.a()) / 255.0);
                }
            }
        }
    }
    (cover, width, height)
}

/// The tile of the app `name` of `project` as `side` by `side` pixels of red, green, blue and
/// opacity. The corners are clear.
pub fn rgba(name: &str, project: &str, side: u32) -> Vec<u8> {
    let [background, ink, border] = colours(project).map(rgb);
    let size = side as f32;
    let radius = size / 4.5;
    let line = (size / 48.0).max(1.0);
    let (cover, width, height) = written(&letters(name), size * 0.46);
    let (left, top) = (
        (side as usize).saturating_sub(width) / 2,
        (side as usize).saturating_sub(height) / 2,
    );
    let mut pixels = vec![0u8; (side * side * 4) as usize];
    for (index, pixel) in pixels.as_chunks_mut::<4>().0.iter_mut().enumerate() {
        let (x, y) = (index as u32 % side, index as u32 / side);
        let edge = outside(x, y, size, 0.0, radius);
        let alpha = (0.5 - edge).clamp(0.0, 1.0);
        if alpha == 0.0 {
            continue;
        }
        // The border is the outermost `line` pixels, softened where it meets the background.
        let inner = outside(x, y, size, line, radius);
        let mut colour = mix(background, border, inner + 0.5);
        let (tx, ty) = (
            (x as usize).wrapping_sub(left),
            (y as usize).wrapping_sub(top),
        );
        if tx < width && ty < height {
            colour = mix(colour, ink, cover[ty * width + tx]);
        }
        pixel.copy_from_slice(&[
            colour[0],
            colour[1],
            colour[2],
            (alpha * 255.0).round() as u8,
        ]);
    }
    pixels
}

fn failed(error: impl std::fmt::Display) -> io::Error {
    io::Error::other(error.to_string())
}

/// The tile as a PNG file's bytes.
pub fn png(name: &str, project: &str, side: u32) -> io::Result<Vec<u8>> {
    let mut file = Vec::new();
    let mut encoder = png::Encoder::new(&mut file, side, side);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    let mut writer = encoder.write_header().map_err(failed)?;
    writer
        .write_image_data(&rgba(name, project, side))
        .map_err(failed)?;
    writer.finish().map_err(failed)?;
    Ok(file)
}

/// The tile as an icon file for Windows: one PNG image for each size the system asks for.
pub fn ico(name: &str, project: &str) -> io::Result<Vec<u8>> {
    let images = ICON_SIDES
        .iter()
        .map(|side| png(name, project, *side))
        .collect::<io::Result<Vec<_>>>()?;
    let count = images.len() as u16;
    let mut file = vec![0, 0, 1, 0];
    file.extend(count.to_le_bytes());
    let mut offset = 6 + 16 * u32::from(count);
    for (side, image) in ICON_SIDES.iter().zip(&images) {
        // A side of 256 is written as 0.
        let short = u8::try_from(*side).unwrap_or(0);
        file.extend([short, short, 0, 0, 1, 0, 32, 0]);
        file.extend((image.len() as u32).to_le_bytes());
        file.extend(offset.to_le_bytes());
        offset += image.len() as u32;
    }
    images.iter().for_each(|image| file.extend(image));
    Ok(file)
}

/// Writes the tile to `file`: an icon file for a name that ends in `.ico`, a PNG image otherwise.
pub fn write(file: &Path, name: &str, project: &str) -> io::Result<()> {
    let is_ico = file
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("ico"));
    let bytes = if is_ico {
        ico(name, project)?
    } else {
        png(name, project, IMAGE_SIDE)?
    };
    std::fs::write(file, bytes)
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
            ("3D viewer", "3v"),
            ("Résumé builder", "Rb"),
            ("", ""),
            ("!!", ""),
        ] {
            assert_eq!(letters(name), expected, "{name}");
        }
    }

    #[test]
    fn the_palette_and_a_project_s_colour_are_the_website_s() {
        let file = concat!(env!("CARGO_MANIFEST_DIR"), "/../shell/src/tile-palette.ts");
        let source = std::fs::read_to_string(file).unwrap();
        let listed: Vec<u32> = source
            .split('#')
            .skip(1)
            .filter_map(|rest| u32::from_str_radix(rest.get(..6)?, 16).ok())
            .collect();
        assert_eq!(listed, PALETTE.concat());
        assert_eq!(colours("example"), PALETTE[1]);
        assert_eq!(colours("pdf-toolkit"), PALETTE[6]);
    }

    fn pixel(image: &[u8], side: u32, x: u32, y: u32) -> [u8; 4] {
        let at = ((y * side + x) * 4) as usize;
        [image[at], image[at + 1], image[at + 2], image[at + 3]]
    }

    #[test]
    fn a_tile_has_clear_corners_a_border_and_letters_in_the_project_s_colours() {
        let side = 64;
        let image = rgba("PDF toolkit", "pdf-toolkit", side);
        let [background, ink, border] = colours("pdf-toolkit").map(rgb);
        assert_eq!(image.len(), (side * side * 4) as usize);
        assert_eq!(pixel(&image, side, 0, 0)[3], 0);
        assert_eq!(pixel(&image, side, side - 1, side - 1)[3], 0);
        assert_eq!(
            pixel(&image, side, side / 2, 0),
            [border[0], border[1], border[2], 255]
        );
        assert_eq!(
            pixel(&image, side, 6, side / 2),
            [background[0], background[1], background[2], 255]
        );
        let inked = image
            .as_chunks::<4>()
            .0
            .iter()
            .filter(|p| p[..3] == ink)
            .count();
        assert!(inked > 20, "{inked} pixels of ink");
        // The letters sit in the middle: no ink in the outer quarter.
        for (index, p) in image.as_chunks::<4>().0.iter().enumerate() {
            let (x, y) = (index as u32 % side, index as u32 / side);
            let outer =
                x < side / 8 || x >= side - side / 8 || y < side / 4 || y >= side - side / 4;
            assert!(!(outer && p[..3] == ink), "ink at {x},{y}");
        }
        // A name without letters the font has is still a tile.
        let plain = rgba("日本", "pdf-toolkit", side);
        assert_eq!(pixel(&plain, side, side / 2, side / 2)[3], 255);
    }

    #[test]
    fn the_files_are_a_png_image_and_an_icon_with_every_size() {
        let image = png("Notes", "notes", 32).unwrap();
        assert_eq!(&image[..8], b"\x89PNG\r\n\x1a\n");
        let decoder = png::Decoder::new(std::io::Cursor::new(&image));
        let mut reader = decoder.read_info().unwrap();
        let mut pixels = vec![0; reader.output_buffer_size().unwrap()];
        let info = reader.next_frame(&mut pixels).unwrap();
        assert_eq!((info.width, info.height), (32, 32));
        assert_eq!(&pixels[..info.buffer_size()], rgba("Notes", "notes", 32));

        let icon = ico("Notes", "notes").unwrap();
        assert_eq!(&icon[..6], [0, 0, 1, 0, 4, 0]);
        let mut end = 6 + 16 * 4;
        for (entry, side) in ICON_SIDES.iter().enumerate() {
            let at = 6 + 16 * entry;
            assert_eq!(u32::from(icon[at]), side % 256);
            let size =
                u32::from_le_bytes([icon[at + 8], icon[at + 9], icon[at + 10], icon[at + 11]])
                    as usize;
            let offset =
                u32::from_le_bytes([icon[at + 12], icon[at + 13], icon[at + 14], icon[at + 15]])
                    as usize;
            assert_eq!(offset, end);
            assert_eq!(&icon[offset..offset + 8], b"\x89PNG\r\n\x1a\n");
            end += size;
        }
        assert_eq!(end, icon.len());

        let folder =
            std::env::temp_dir().join(format!("openware-window-tile-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        write(&folder.join("icon.ICO"), "Notes", "notes").unwrap();
        write(&folder.join("icon.png"), "Notes", "notes").unwrap();
        assert_eq!(std::fs::read(folder.join("icon.ICO")).unwrap(), icon);
        assert_eq!(
            &std::fs::read(folder.join("icon.png")).unwrap()[..4],
            b"\x89PNG"
        );
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
