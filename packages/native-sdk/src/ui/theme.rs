//! The suite's theme: the tokens of packages/tool-sdk/styles/theme.json, which browser tools read
//! as CSS variables, applied to egui.

use egui::epaint::Shadow;
use egui::style::{HandleShape, WidgetVisuals};
use egui::{
    Color32, Context, CornerRadius, FontData, FontDefinitions, FontFamily, FontId, Margin, Stroke,
    Style, TextStyle, Theme, Ui, vec2,
};
use std::collections::BTreeMap;
use std::sync::{Arc, OnceLock};

const THEME: &str = include_str!("../../../tool-sdk/styles/theme.json");

type Tokens = BTreeMap<String, String>;

/// The tokens of the light theme and of the dark theme.
fn tokens() -> &'static [Tokens; 2] {
    static TOKENS: OnceLock<[Tokens; 2]> = OnceLock::new();
    TOKENS.get_or_init(|| {
        let all: BTreeMap<String, Tokens> = serde_json::from_str(THEME).unwrap_or_default();
        ["light", "dark"].map(|theme| all.get(theme).cloned().unwrap_or_default())
    })
}

fn token(dark: bool, name: &str) -> &'static str {
    tokens()[usize::from(dark)]
        .get(name)
        .map_or("", String::as_str)
}

/// A colour token of the theme the window is shown in, such as `accent` or `surface-sunken`.
/// A tool paints its own parts, such as a waveform, in these.
pub fn color(ui: &Ui, name: &str) -> Color32 {
    color_of(ui.visuals().dark_mode, name)
}

/// A colour token of the dark or the light theme.
pub fn color_of(dark: bool, name: &str) -> Color32 {
    parse_color(token(dark, name)).unwrap_or(Color32::GRAY)
}

/// A length token in pixels, such as `space-2` or `control-height`.
pub fn size(name: &str) -> f32 {
    let text = token(false, name);
    text.strip_suffix("px")
        .and_then(|number| number.parse().ok())
        .unwrap_or_default()
}

/// A colour written as `#rrggbb` or as `rgb(r g b / alpha)`.
fn parse_color(text: &str) -> Option<Color32> {
    if let Some(digits) = text.strip_prefix('#') {
        let channel = |at: usize| u8::from_str_radix(digits.get(at..at + 2)?, 16).ok();
        return Some(Color32::from_rgb(channel(0)?, channel(2)?, channel(4)?));
    }
    let inner = text.strip_prefix("rgb(")?.strip_suffix(')')?;
    let (channels, alpha) = inner.split_once('/').unwrap_or((inner, "1"));
    let mut parts = channels.split_whitespace().map(str::parse::<u8>);
    let (r, g, b) = (
        parts.next()?.ok()?,
        parts.next()?.ok()?,
        parts.next()?.ok()?,
    );
    let alpha = (alpha.trim().parse::<f32>().ok()? * 255.0).round() as u8;
    Some(Color32::from_rgba_unmultiplied(r, g, b, alpha))
}

/// A shadow written as `x y blur rgb(...)`.
fn shadow(dark: bool, name: &str) -> Shadow {
    let text = token(dark, name);
    let (lengths, color) = text.split_once(" rgb").unwrap_or((text, ""));
    let mut lengths = lengths
        .split_whitespace()
        .map(|length| length.trim_end_matches("px").parse::<f32>().unwrap_or(0.0));
    let (x, y, blur) = (lengths.next(), lengths.next(), lengths.next());
    Shadow {
        offset: [x.unwrap_or(0.0) as i8, y.unwrap_or(0.0) as i8],
        blur: blur.unwrap_or(0.0) as u8,
        spread: 0,
        color: parse_color(&format!("rgb{color}")).unwrap_or(Color32::TRANSPARENT),
    }
}

/// Gives the window the suite's look in both themes: its colours, sizes, spacing and icons. Call it
/// once, when the app is created, before the first frame. The window then follows the system's
/// theme, or the one set with `Context::set_theme`.
pub fn install(context: &Context) {
    let mut fonts = FontDefinitions::default();
    let icons = FontData::from_static(crate::icons::FONT);
    let name = crate::icons::FONT_NAME.to_owned();
    fonts.font_data.insert(name.clone(), Arc::new(icons));
    for family in [FontFamily::Proportional, FontFamily::Monospace] {
        fonts.families.entry(family).or_default().push(name.clone());
    }
    if let Some(font) = system_font() {
        let system = String::from("system");
        fonts
            .font_data
            .insert(system.clone(), Arc::new(FontData::from_owned(font)));
        let text = fonts.families.entry(FontFamily::Proportional).or_default();
        text.insert(0, system);
    }
    context.set_fonts(fonts);
    context.style_mut_of(Theme::Light, |style| apply(style, false));
    context.style_mut_of(Theme::Dark, |style| apply(style, true));
}

/// The system's interface font, which the suite's `font-sans` token names first, on a system
/// where its file is known: Segoe UI on Windows. Elsewhere the toolkit's own font is used.
fn system_font() -> Option<Vec<u8>> {
    if !cfg!(windows) {
        return None;
    }
    let root = std::env::var_os("SystemRoot")?;
    let file = std::path::Path::new(&root)
        .join("Fonts")
        .join("segoeui.ttf");
    std::fs::read(file).ok()
}

fn apply(style: &mut Style, dark: bool) {
    let color = |name| color_of(dark, name);
    let text = |token, family| FontId::new(size(token), family);
    style.text_styles = BTreeMap::from([
        (
            TextStyle::Small,
            text("font-size-sm", FontFamily::Proportional),
        ),
        (
            TextStyle::Body,
            text("font-size-md", FontFamily::Proportional),
        ),
        (
            TextStyle::Button,
            text("font-size-md", FontFamily::Proportional),
        ),
        (
            TextStyle::Heading,
            text("font-size-xl", FontFamily::Proportional),
        ),
        (
            TextStyle::Monospace,
            text("font-size-md", FontFamily::Monospace),
        ),
    ]);

    let spacing = &mut style.spacing;
    spacing.item_spacing = vec2(size("space-2"), size("space-2"));
    spacing.button_padding = vec2(size("space-3"), size("space-1"));
    spacing.interact_size = vec2(size("control-height-large"), size("control-height"));
    spacing.window_margin = Margin::same(size("space-6") as i8);
    spacing.menu_margin = Margin::same(size("space-1") as i8);
    spacing.icon_width = 18.0;
    spacing.icon_width_inner = 10.0;
    spacing.icon_spacing = size("space-2");
    spacing.slider_width = 160.0;
    spacing.slider_rail_height = size("space-1");
    spacing.text_edit_width = 240.0;
    spacing.combo_width = 160.0;
    spacing.tooltip_width = 320.0;

    let radius = CornerRadius::same(size("radius") as u8);
    let visuals = &mut style.visuals;
    visuals.dark_mode = dark;
    visuals.override_text_color = None;
    visuals.weak_text_color = Some(color("text-muted"));
    visuals.hyperlink_color = color("accent");
    visuals.panel_fill = color("surface");
    visuals.window_fill = color("surface-raised");
    visuals.window_stroke = Stroke::new(1.0, color("border"));
    visuals.window_corner_radius = CornerRadius::same(size("radius-large") as u8);
    visuals.window_shadow = shadow(dark, "shadow-large");
    visuals.popup_shadow = shadow(dark, "shadow");
    visuals.menu_corner_radius = radius;
    visuals.extreme_bg_color = color("surface-sunken");
    visuals.text_edit_bg_color = Some(color("surface-sunken"));
    visuals.faint_bg_color = color("surface-hover");
    visuals.code_bg_color = color("surface-sunken");
    visuals.warn_fg_color = color("warning");
    visuals.error_fg_color = color("danger");
    visuals.selection.bg_fill = color("accent-subtle");
    visuals.selection.stroke = Stroke::new(2.0, color("accent"));
    visuals.text_cursor.stroke = Stroke::new(2.0, color("text"));
    visuals.slider_trailing_fill = true;
    visuals.handle_shape = HandleShape::Circle;
    visuals.button_frame = true;
    visuals.interact_cursor = None;
    visuals.disabled_alpha = 0.5;

    let widget = |fill, edge, ink| WidgetVisuals {
        bg_fill: color(fill),
        weak_bg_fill: color(fill),
        bg_stroke: Stroke::new(1.0, color(edge)),
        corner_radius: radius,
        fg_stroke: Stroke::new(1.5, color(ink)),
        expansion: 0.0,
    };
    visuals.widgets.noninteractive = widget("surface", "border", "text");
    visuals.widgets.inactive = widget("surface-hover", "border-strong", "text");
    visuals.widgets.hovered = widget("surface-active", "border-strong", "text");
    visuals.widgets.active = widget("surface-active", "focus", "text");
    visuals.widgets.open = widget("surface-active", "border-strong", "text");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_are_read_as_colours_and_lengths_in_both_themes() {
        assert_eq!(
            color_of(false, "accent"),
            Color32::from_rgb(0x0b, 0x5e, 0xcb)
        );
        assert_eq!(
            color_of(true, "accent"),
            Color32::from_rgb(0x5b, 0xa0, 0xf8)
        );
        assert_eq!(
            color_of(false, "overlay"),
            Color32::from_rgba_unmultiplied(0, 0, 0, 102)
        );
        assert_eq!(size("control-height"), 32.0);
        assert_eq!(size("space-2"), 8.0);
        let large = shadow(true, "shadow-large");
        assert_eq!((large.offset, large.blur), ([0, 12], 32));
        assert_eq!(large.color, Color32::from_rgba_unmultiplied(0, 0, 0, 153));
    }

    #[test]
    fn every_colour_the_theme_uses_is_a_token_of_both_themes() {
        let used = [
            "accent",
            "accent-subtle",
            "border",
            "border-strong",
            "danger",
            "focus",
            "surface",
            "surface-active",
            "surface-hover",
            "surface-raised",
            "surface-sunken",
            "text",
            "text-muted",
            "warning",
        ];
        for dark in [false, true] {
            for name in used {
                assert!(parse_color(token(dark, name)).is_some(), "{name}");
            }
        }
    }

    #[test]
    fn installing_gives_both_themes_the_suite_sizes() {
        let context = Context::default();
        install(&context);
        for theme in [Theme::Light, Theme::Dark] {
            let style = context.style_of(theme);
            assert_eq!(style.spacing.interact_size.y, 32.0);
            assert_eq!(style.text_styles[&TextStyle::Body].size, 14.0);
            assert_eq!(style.visuals.dark_mode, theme == Theme::Dark);
        }
    }
}
