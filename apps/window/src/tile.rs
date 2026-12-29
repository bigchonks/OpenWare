//! An app's icon as an image: the window's icon and the image of the app's entry in the application
//! menu. The bundle holds it as a picture among the website's files, drawn from the same file the
//! website shows (`apps/shell/public/app-icons`).

use std::io;
use std::path::Path;

use crate::bundle::{Bundle, Origin};

/// The sizes an icon file for Windows holds.
const ICON_SIDES: [u32; 4] = [16, 32, 48, 256];
/// The side of the image a menu entry on Linux shows.
const IMAGE_SIDE: u32 = 256;
/// The largest picture taken, on a side.
const MOST_SIDE: u32 = 1024;

fn failed(error: impl std::fmt::Display) -> io::Error {
    io::Error::other(error.to_string())
}

/// A square picture: rows of red, green, blue and opacity.
pub struct Tile {
    pixels: Vec<u8>,
    side: u32,
}

impl Tile {
    /// The icon of the bundle's app.
    pub fn of(bundle: &Bundle) -> io::Result<Self> {
        let path = format!("app-icons/{}.png", bundle.app().project);
        let found = bundle.find(Origin::Shell, &path);
        Self::read(&bundle.read(found.ok_or_else(|| failed("the app has no icon"))?)?)
    }

    fn read(file: &[u8]) -> io::Result<Self> {
        let decoder = png::Decoder::new(io::Cursor::new(file));
        let mut reader = decoder.read_info().map_err(failed)?;
        let (width, height) = reader.info().size();
        let plain = (png::ColorType::Rgba, png::BitDepth::Eight);
        if width != height || width == 0 || width > MOST_SIDE || reader.output_color_type() != plain
        {
            return Err(failed(
                "the app's icon is not a square picture with opacity",
            ));
        }
        let mut pixels = vec![0; reader.output_buffer_size().unwrap_or_default()];
        reader.next_frame(&mut pixels).map_err(failed)?;
        let side = width;
        Ok(Self { pixels, side })
    }

    /// The picture at `side` by `side` pixels. Each is the mean of the part it covers, where a
    /// clear pixel's colour does not count.
    pub fn rgba(&self, side: u32) -> Vec<u8> {
        let part = |at: u32| {
            let start = at * self.side / side;
            start..((at + 1) * self.side / side).max(start + 1)
        };
        let mean = |x: u32, y: u32| {
            let (mut sums, mut opacity, mut count) = ([0u64; 3], 0u64, 0u64);
            for (row, column) in part(y).flat_map(|row| part(x).map(move |column| (row, column))) {
                let at = ((row * self.side + column) * 4) as usize;
                let alpha = u64::from(self.pixels[at + 3]);
                for (sum, value) in sums.iter_mut().zip(&self.pixels[at..at + 3]) {
                    *sum += u64::from(*value) * alpha;
                }
                (opacity, count) = (opacity + alpha, count + 1);
            }
            let [r, g, b] = sums.map(|sum| (sum / opacity.max(1)) as u8);
            [r, g, b, (opacity / count.max(1)) as u8]
        };
        (0..side)
            .flat_map(|y| (0..side).flat_map(move |x| mean(x, y)))
            .collect()
    }

    /// The picture as a PNG file's bytes.
    fn png(&self, side: u32) -> io::Result<Vec<u8>> {
        let mut file = Vec::new();
        let mut encoder = png::Encoder::new(&mut file, side, side);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().map_err(failed)?;
        writer.write_image_data(&self.rgba(side)).map_err(failed)?;
        writer.finish().map_err(failed)?;
        Ok(file)
    }

    /// The picture as an icon file for Windows: one PNG image for each size the system asks for.
    fn ico(&self) -> io::Result<Vec<u8>> {
        let images = ICON_SIDES
            .iter()
            .map(|side| self.png(*side))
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

    /// Writes the picture to `file`: an icon file for a name that ends in `.ico`, a PNG image
    /// otherwise.
    pub fn write(&self, file: &Path) -> io::Result<()> {
        let is_ico = file
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("ico"));
        let bytes = if is_ico {
            self.ico()?
        } else {
            self.png(IMAGE_SIDE)?
        };
        std::fs::write(file, bytes)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bundle::testing;

    const PICTURE: &str = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../shell/public/app-icons/pdf-toolkit.png"
    );

    fn tile() -> Tile {
        Tile::read(&std::fs::read(PICTURE).unwrap()).unwrap()
    }

    #[test]
    fn a_picture_keeps_its_size_and_shrinks_to_the_mean_of_what_it_covers() {
        let tile = tile();
        assert_eq!((tile.side, tile.rgba(256)), (256, tile.pixels.clone()));
        let small = tile.rgba(16);
        assert_eq!(small.len(), 16 * 16 * 4);
        assert_eq!(small[3], 0, "the corner is clear");
        let four = Tile {
            pixels: [
                [200, 0, 0, 255],
                [100, 0, 0, 255],
                [0, 90, 0, 0],
                [0, 90, 0, 0],
            ]
            .concat(),
            side: 2,
        };
        assert_eq!(four.rgba(1), [150, 0, 0, 127]);
        assert_eq!(four.rgba(4)[..8], [200, 0, 0, 255, 200, 0, 0, 255]);
    }

    #[test]
    fn a_bundle_gives_its_project_s_picture_or_a_problem() {
        let picture = std::fs::read(PICTURE).unwrap();
        let page = ("shell", "index.html", b"<html>".as_slice());
        let tool = ("tool", "index.html", b"<html>".as_slice());
        let open = |icon: &[u8], name: &str| {
            let path = std::env::temp_dir().join(format!(
                "openware-window-icon-{}-{name}",
                std::process::id()
            ));
            let icon = ("shell", "app-icons/pdf.png", icon);
            std::fs::write(&path, testing::bytes(&testing::app(), &[page, tool, icon])).unwrap();
            let bundle = Bundle::open(&path).unwrap();
            std::fs::remove_file(&path).unwrap();
            Tile::of(&bundle)
        };
        assert_eq!(open(&picture, "good").unwrap().pixels, tile().pixels);
        assert!(open(b"no picture", "bad").is_err());
    }

    #[test]
    fn the_files_are_a_png_image_and_an_icon_with_every_size() {
        let tile = tile();
        let small = tile.png(32).unwrap();
        assert_eq!(Tile::read(&small).unwrap().pixels, tile.rgba(32));

        let icon = tile.ico().unwrap();
        assert_eq!(&icon[..6], [0, 0, 1, 0, 4, 0]);
        let mut end = 6 + 16 * 4;
        for (entry, side) in ICON_SIDES.iter().enumerate() {
            let at = 6 + 16 * entry;
            assert_eq!(u32::from(icon[at]), side % 256);
            let number = |at: usize| u32::from_le_bytes(icon[at..at + 4].try_into().unwrap());
            let (size, offset) = (number(at + 8) as usize, number(at + 12) as usize);
            assert_eq!(offset, end);
            assert_eq!(
                Tile::read(&icon[offset..offset + size]).unwrap().side,
                *side
            );
            end += size;
        }
        assert_eq!(end, icon.len());

        let folder =
            std::env::temp_dir().join(format!("openware-window-tile-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        tile.write(&folder.join("icon.ICO")).unwrap();
        tile.write(&folder.join("icon.png")).unwrap();
        assert_eq!(std::fs::read(folder.join("icon.ICO")).unwrap(), icon);
        let image = std::fs::read(folder.join("icon.png")).unwrap();
        assert_eq!(Tile::read(&image).unwrap().side, IMAGE_SIDE);
        std::fs::remove_dir_all(&folder).unwrap();
    }
}
