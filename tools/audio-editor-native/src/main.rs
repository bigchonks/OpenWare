//! The native audio editor's entry point.

fn main() -> eframe::Result {
    let options = eframe::NativeOptions {
        viewport: eframe::egui::ViewportBuilder::default()
            .with_title("Audio editor")
            .with_inner_size([1024.0, 640.0]),
        ..Default::default()
    };
    eframe::run_native("Audio editor", options, Box::new(|_| Ok(Box::new(Editor))))
}

struct Editor;

impl eframe::App for Editor {
    fn ui(&mut self, ui: &mut eframe::egui::Ui, _frame: &mut eframe::Frame) {
        eframe::egui::CentralPanel::default().show(ui, |ui| {
            ui.heading("Audio editor");
        });
    }
}
