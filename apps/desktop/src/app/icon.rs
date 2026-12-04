//! The window's icon: four rounded squares, as a grid of apps, drawn here so that no image file
//! is needed.

use eframe::egui::IconData;

const SIDE: usize = 64;

/// How much of the pixel at `(x, y)` a rounded square covers, from 0 to 255: its edge is
/// softened over one pixel.
fn cover(x: usize, y: usize, (left, top): (f32, f32), side: f32, radius: f32) -> u8 {
    let half = side / 2.0;
    let dx = ((x as f32 + 0.5) - (left + half)).abs() - (half - radius);
    let dy = ((y as f32 + 0.5) - (top + half)).abs() - (half - radius);
    let outside = dx.max(0.0).hypot(dy.max(0.0)) + dx.max(dy).min(0.0) - radius;
    ((0.5 - outside).clamp(0.0, 1.0) * 255.0) as u8
}

pub fn icon() -> IconData {
    let (side, gap, margin) = (24.0, 6.0, 5.0);
    // Openware's accent, and its lighter shade for the square that marks one app of the four.
    let [accent, mark] =
        ["accent-fill", "accent"].map(|token| openware_native::ui::color_of(true, token));
    let mut rgba = vec![0u8; SIDE * SIDE * 4];
    for (index, pixel) in rgba.as_chunks_mut::<4>().0.iter_mut().enumerate() {
        let (x, y) = (index % SIDE, index / SIDE);
        for square in 0..4usize {
            let corner = (
                margin + (square % 2) as f32 * (side + gap),
                margin + (square / 2) as f32 * (side + gap),
            );
            let alpha = cover(x, y, corner, side, 6.0);
            if alpha > 0 {
                let colour = if square == 1 { mark } else { accent };
                pixel.copy_from_slice(&[colour.r(), colour.g(), colour.b(), alpha]);
            }
        }
    }
    IconData {
        rgba,
        width: SIDE as u32,
        height: SIDE as u32,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_icon_is_four_squares_on_nothing() {
        let icon = icon();
        assert_eq!(icon.rgba.len(), SIDE * SIDE * 4);
        let alpha = |x: usize, y: usize| icon.rgba[(y * SIDE + x) * 4 + 3];
        assert_eq!(alpha(0, 0), 0);
        assert_eq!(alpha(32, 32), 0);
        for centre in [(17, 17), (47, 17), (17, 47), (47, 47)] {
            assert_eq!(alpha(centre.0, centre.1), 255);
        }
    }
}
