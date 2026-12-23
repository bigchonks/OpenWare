//! Starting a tool's window: the system's on the desktop, the page's canvas in a browser.

use eframe::egui;

/// The window a tool opens. A browser page has its own size and title.
#[derive(Clone, Debug)]
pub struct Window {
    /// The title, already in the person's language.
    pub title: String,
    /// The width and height it opens with, in points.
    pub size: [f32; 2],
    /// Whether Ctrl+X, Ctrl+C and Ctrl+V reach the tool as the clipboard's commands. A tool that
    /// gives those keys a meaning of its own turns this off.
    pub clipboard_shortcuts: bool,
}

/// Whether a tool can close its own window, as File > Exit does. The person closes a browser page.
pub const CAN_CLOSE: bool = cfg!(not(target_arch = "wasm32"));

/// Whether the clipboard's keys come to a tool as text to cut, copy and paste besides as keys,
/// whatever [`Window::clipboard_shortcuts`] says. A browser's do, so there a tool that gives the
/// keys a meaning of its own hands none of them on to its text fields.
pub const TEXT_KEYS_COME: bool = cfg!(target_arch = "wasm32");

/// Shows the tool that `make` makes, with Openware's look in place. On the desktop it returns when
/// the window closes, with why it could not open if it could not. In a browser it returns at once
/// and the page goes on showing the tool.
pub fn run<A: eframe::App + 'static>(
    window: Window,
    make: impl FnOnce(&egui::Context) -> A + 'static,
) -> Result<(), String> {
    let create: eframe::AppCreator<'static> = Box::new(|creation| {
        crate::ui::install(&creation.egui_ctx);
        Ok(Box::new(make(&creation.egui_ctx)))
    });
    show(window, create)
}

#[cfg(not(target_arch = "wasm32"))]
fn show(window: Window, create: eframe::AppCreator<'static>) -> Result<(), String> {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title(&window.title)
            .with_inner_size(window.size),
        clipboard_shortcuts: window.clipboard_shortcuts,
        ..Default::default()
    };
    eframe::run_native(&window.title, options, create).map_err(|error| error.to_string())
}

#[cfg(target_arch = "wasm32")]
fn show(_window: Window, create: eframe::AppCreator<'static>) -> Result<(), String> {
    use wasm_bindgen::JsCast;

    let canvas = crate::page::value("canvas")
        .dyn_into()
        .map_err(|_| "The page has no canvas for the tool".to_owned())?;
    let create: eframe::AppCreator<'static> = Box::new(|creation| {
        crate::access::mirror(&creation.egui_ctx);
        // Openware's theme, not the computer's.
        let light = crate::page::value("theme").as_string().as_deref() == Some("light");
        let theme = if light {
            egui::Theme::Light
        } else {
            egui::Theme::Dark
        };
        creation.egui_ctx.set_theme(theme);
        create(creation)
    });
    wasm_bindgen_futures::spawn_local(async move {
        let runner = eframe::WebRunner::new();
        let started = runner.start(canvas, eframe::WebOptions::default(), create);
        match started.await {
            Ok(()) => crate::page::tell("started", &[]),
            Err(problem) => crate::page::tell("failed", &[problem]),
        }
    });
    Ok(())
}
