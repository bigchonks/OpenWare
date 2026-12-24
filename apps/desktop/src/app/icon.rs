//! Openware's logo, for the window's icon and the sidebar. `assets/logo-128.rgba` is docs/brand/logo.png
//! as plain pixels, so that nothing has to read an image file.

use eframe::egui::{ColorImage, Context, IconData, Id, TextureHandle, TextureOptions};

const SIDE: usize = 128;
const PIXELS: &[u8; SIDE * SIDE * 4] = include_bytes!("../../assets/logo-128.rgba");

pub fn icon() -> IconData {
    IconData {
        rgba: PIXELS.to_vec(),
        width: SIDE as u32,
        height: SIDE as u32,
    }
}

/// The logo as a texture, made the first time a context draws it.
pub fn texture(context: &Context) -> TextureHandle {
    let id = Id::new("openware-logo");
    if let Some(made) = context.data(|data| data.get_temp::<TextureHandle>(id)) {
        return made;
    }
    let image = ColorImage::from_rgba_unmultiplied([SIDE, SIDE], PIXELS);
    let made = context.load_texture("openware-logo", image, TextureOptions::LINEAR);
    context.data_mut(|data| data.insert_temp(id, made.clone()));
    made
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_icon_is_the_o_on_nothing() {
        let icon = icon();
        assert_eq!(icon.rgba.len(), SIDE * SIDE * 4);
        let alpha = |x: usize, y: usize| icon.rgba[(y * SIDE + x) * 4 + 3];
        assert_eq!(alpha(0, 0), 0);
        assert_eq!(alpha(SIDE / 2, SIDE / 2), 0);
        assert!(alpha(SIDE / 8, SIDE / 2) > 240);
    }
}
