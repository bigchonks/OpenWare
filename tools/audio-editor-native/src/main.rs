//! The native audio editor's entry point, installed and in a browser page.

use audio_editor_native::app::launch;
use audio_editor_native::model::tool::TOOL;
use openware_native::text;
use std::process::Termination;

fn main() -> impl Termination {
    text::install(TOOL, openware_native::catalogs!());
    launch()
}
