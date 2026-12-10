//! The native audio editor's entry point: the command line and MCP server when its arguments name
//! a mode, else the window.

use audio_editor_native::app::{Editor, given_files, session, start};
use audio_editor_native::features::agents;
use audio_editor_native::model::updates::TOOL;
use openware_native::text::{self, t};
use std::process::ExitCode;

fn main() -> eframe::Result<ExitCode> {
    text::install(TOOL, openware_native::catalogs!());
    let args: Vec<String> = std::env::args().skip(1).collect();
    if let Some(code) = agents::run(&args, session) {
        return Ok(ExitCode::from(code));
    }
    // A window of the editor that is open already takes the files and comes to the front.
    let Some(window) = openware_native::single::window(TOOL, &given_files()) else {
        return Ok(ExitCode::SUCCESS);
    };
    let options = eframe::NativeOptions {
        viewport: eframe::egui::ViewportBuilder::default()
            .with_title(t("Audio editor"))
            .with_inner_size([1024.0, 640.0]),
        // Ctrl+X, Ctrl+C and Ctrl+V cut, copy and paste audio; the editor hands them to text fields.
        clipboard_shortcuts: false,
        ..Default::default()
    };
    let session = start();
    let editor =
        |creation: &eframe::CreationContext| Editor::new(session, window, &creation.egui_ctx);
    eframe::run_native(
        "Audio editor",
        options,
        Box::new(|c| Ok(Box::new(editor(c)))),
    )?;
    Ok(ExitCode::SUCCESS)
}
