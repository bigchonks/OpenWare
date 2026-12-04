//! The look of the controls, checked against Openware stylesheet for browser tools
//! (packages/tool-sdk/styles/openware.css). Each expectation here is written by hand from the
//! stylesheet's rules, not read from the controls' code, so a control whose look changes fails
//! here until the reference is changed on purpose too. A native tool and a browser tool then
//! show the same button in the same colours.

use super::testing::{Window, rect_at, text_color};
use super::*;
use crate::icons;
use egui::{Color32, Rect, Response, Shape, Theme, Ui};
use std::cell::Cell;

/// A colour as the stylesheet names it.
#[derive(Clone, Copy)]
enum Paint {
    Token(&'static str),
    Clear,
    /// `color-mix(in srgb, <first>, <second> 10%)`.
    Mixed(&'static str, &'static str),
}

impl Paint {
    fn color(self, dark: bool) -> Color32 {
        match self {
            Paint::Token(token) => color_of(dark, token),
            Paint::Clear => Color32::TRANSPARENT,
            Paint::Mixed(first, second) => {
                let (first, second) = (color_of(dark, first), color_of(dark, second));
                let channel =
                    |a: u8, b: u8| (f32::from(a) * 0.9 + f32::from(b) * 0.1).round() as u8;
                Color32::from_rgb(
                    channel(first.r(), second.r()),
                    channel(first.g(), second.g()),
                    channel(first.b(), second.b()),
                )
            }
        }
    }
}

/// One kind of button: how it is drawn, the text it shows, its background at rest, under the
/// pointer and held down, and its text colour.
type Kind = (
    fn(&mut Ui) -> Response,
    &'static str,
    [Paint; 3],
    &'static str,
);

/// openware.css: `button`, `button.primary`, `button.danger`, `button[aria-pressed="true"]` and
/// `button.quiet`, which an icon button is.
fn kinds() -> [Kind; 5] {
    use Paint::{Clear, Mixed, Token};
    [
        (
            |ui| button(ui, "Cancel"),
            "Cancel",
            [
                Token("surface-hover"),
                Token("surface-active"),
                Mixed("surface-active", "text"),
            ],
            "text",
        ),
        (
            |ui| primary_button(ui, "Export"),
            "Export",
            [
                Token("accent-fill"),
                Token("accent-fill-hover"),
                Token("accent-fill-active"),
            ],
            "accent-fill-text",
        ),
        (
            |ui| danger_button(ui, "Delete"),
            "Delete",
            [
                Token("danger-fill"),
                Token("danger-fill-hover"),
                Token("danger-fill-active"),
            ],
            "danger-fill-text",
        ),
        (
            |ui| toggle_button(ui, "Mute", true),
            "Mute",
            [Token("accent-subtle"); 3],
            "accent",
        ),
        (
            |ui| icon_button(ui, icons::PLAY, "Play", None),
            "\u{e13c}",
            [Clear, Token("surface-hover"), Token("surface-active")],
            "text",
        ),
    ]
}

fn window(theme: Theme) -> Window {
    let window = Window::new();
    window.context.set_theme(theme);
    window
}

/// The background painted over `rect`: clear when nothing is.
fn fill(shapes: &[Shape], rect: Rect) -> Color32 {
    let close = |a: egui::Pos2, b: egui::Pos2| (a - b).length() < 0.5;
    let over = |shape: &&Shape| matches!(shape, Shape::Rect(painted) if close(painted.rect.min, rect.min) && close(painted.rect.max, rect.max));
    match shapes.iter().find(over) {
        Some(_) => rect_at(shapes, rect).fill,
        None => Color32::TRANSPARENT,
    }
}

#[test]
fn buttons_take_the_stylesheets_colours_at_rest_under_the_pointer_and_held_down() {
    for theme in [Theme::Light, Theme::Dark] {
        let dark = theme == Theme::Dark;
        for (draw, text, [rest, hover, held], ink) in kinds() {
            let window = window(theme);
            let place = Cell::new(Rect::NOTHING);
            let mut show = |ui: &mut Ui| place.set(draw(ui).rect);
            window.show(&mut show);
            let rect = place.get();
            let at_rest = window.paint(Vec::new(), &mut show);
            let state = format!("{text} in the {theme:?} theme");
            assert_eq!(fill(&at_rest, rect), rest.color(dark), "{state}, at rest");
            assert_eq!(
                text_color(&at_rest, text),
                color_of(dark, ink),
                "{state}, its text"
            );
            let under = window.point(rect.center(), false, &mut show);
            assert_eq!(
                fill(&under, rect),
                hover.color(dark),
                "{state}, under the pointer"
            );
            let down = window.point(rect.center(), true, &mut show);
            assert_eq!(fill(&down, rect), held.color(dark), "{state}, held down");
        }
    }
}

#[test]
fn a_button_is_a_pill_and_an_icon_button_a_rounded_square() {
    // openware.css: min-block-size control-height (32) and radius-full for a button, a square of
    // control-height with radius (8) for an icon button, and no border on either.
    let window = window(Theme::Light);
    let places = Cell::new([Rect::NOTHING; 2]);
    let mut show = |ui: &mut Ui| {
        places.set([
            primary_button(ui, "Export").rect,
            toggle_icon_button(ui, icons::REPEAT, "Loop", true, None).rect,
        ]);
    };
    window.show(&mut show);
    let shapes = window.paint(Vec::new(), &mut show);
    let [pill, square] = places.get().map(|rect| rect_at(&shapes, rect));
    assert_eq!(pill.rect.height(), 32.0);
    assert_eq!(pill.corner_radius, egui::CornerRadius::same(16));
    assert_eq!(square.rect.size(), egui::vec2(32.0, 32.0));
    assert_eq!(square.corner_radius, egui::CornerRadius::same(8));
    assert!(pill.stroke.is_empty() && square.stroke.is_empty());
}

#[test]
fn a_control_with_the_focus_has_the_stylesheets_ring() {
    // openware.css: `outline: 2px solid var(--openware-focus); outline-offset: 2px`.
    for theme in [Theme::Light, Theme::Dark] {
        let window = window(theme);
        let place = Cell::new(Rect::NOTHING);
        let mut show = |ui: &mut Ui| {
            let response = button(ui, "Cancel");
            response.request_focus();
            place.set(response.rect);
        };
        window.show(&mut show);
        let shapes = window.paint(Vec::new(), &mut show);
        let ring = rect_at(&shapes, place.get().expand(2.0));
        assert_eq!(ring.stroke.width, 2.0);
        assert_eq!(ring.stroke.color, color_of(theme == Theme::Dark, "focus"));
        assert_eq!(ring.fill, Color32::TRANSPARENT);
    }
}

#[test]
fn a_text_field_is_sunken_with_a_strong_edge() {
    // openware.css: `border: 1px solid border-strong; border-radius: radius; background:
    // surface-sunken; min-block-size: control-height`.
    for theme in [Theme::Light, Theme::Dark] {
        let dark = theme == Theme::Dark;
        let window = window(theme);
        let (place, mut title) = (Cell::new(Rect::NOTHING), String::from("Song"));
        let mut show = |ui: &mut Ui| place.set(text_field(ui, "Title", &mut title).rect);
        window.show(&mut show);
        let field = rect_at(&window.paint(Vec::new(), &mut show), place.get());
        assert_eq!(field.fill, color_of(dark, "surface-sunken"));
        assert_eq!(field.stroke.color, color_of(dark, "border-strong"));
        assert_eq!(field.stroke.width, 1.0);
        assert_eq!(field.corner_radius, egui::CornerRadius::same(8));
        assert_eq!(field.rect.height(), 32.0);
    }
}

#[test]
fn notices_are_tinted_boxes_in_their_own_colours() {
    // openware.css: `.notice` and `.notice--success`, `--warning`, `--danger`: the subtle colour
    // behind, the colour itself for the text, radius (8) at the corners.
    let kinds = [
        (Notice::Info, "info"),
        (Notice::Success, "success"),
        (Notice::Warning, "warning"),
        (Notice::Danger, "danger"),
    ];
    for theme in [Theme::Light, Theme::Dark] {
        let dark = theme == Theme::Dark;
        for (kind, token) in kinds {
            let window = window(theme);
            let place = Cell::new(Rect::NOTHING);
            let mut show =
                |ui: &mut Ui| place.set(notice(ui, kind, "Result", "Saved song.wav.").rect);
            window.show(&mut show);
            let (shapes, rect) = (window.paint(Vec::new(), &mut show), place.get());
            let subtle = format!("{token}-subtle");
            assert_eq!(
                rect_at(&shapes, rect).fill,
                color_of(dark, &subtle),
                "{token}"
            );
            assert_eq!(
                text_color(&shapes, "Saved song.wav."),
                color_of(dark, token)
            );
            assert_eq!(
                rect_at(&shapes, rect).corner_radius,
                egui::CornerRadius::same(8)
            );
        }
    }
}
