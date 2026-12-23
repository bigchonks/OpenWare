//! What a tool asks of the computer, in one window: files, kept settings, long work and sound, each
//! behind a button and with what came of it in the status line. It runs on the desktop and in a
//! browser from this same code: `cargo run --offline --features app,audio,files --example services`.

use eframe::egui::{self, CentralPanel};
use openware_native::audio::{self, Playback, Wanted};
use openware_native::files::{self, Ask, Picking};
use openware_native::store::Store;
use openware_native::task::{self, Step, Task};
use openware_native::text::{self, Catalogs};
use openware_native::{app, ui};
use std::f32::consts::TAU;
use std::path::PathBuf;

const TOOL: &str = "openware-services";

struct Services {
    store: Store,
    opening: Option<Picking>,
    saving: Option<Picking>,
    adding: Option<Task<u64>>,
    playing: Option<Playback>,
    said: String,
}

impl Services {
    fn new() -> Self {
        let store = Store::of(TOOL);
        let starts = store
            .read("starts")
            .and_then(|kept| String::from_utf8(kept).ok());
        let starts = starts.and_then(|count| count.parse().ok()).unwrap_or(0) + 1;
        let kept = store.write("starts", starts.to_string().as_bytes());
        let said = match kept {
            Ok(()) => format!("Start {starts}"),
            Err(problem) => problem.to_string(),
        };
        Self {
            store,
            opening: None,
            saving: None,
            adding: None,
            playing: None,
            said,
        }
    }

    /// Takes what has come in since the last frame.
    fn arrived(&mut self, context: &egui::Context) {
        if let Some(paths) = self.opening.as_mut().and_then(Picking::poll) {
            let opened: Vec<String> = paths.iter().map(described).collect();
            (self.opening, self.said) = (None, format!("Opened {}", opened.join("; ")));
        }
        if let Some(paths) = self.saving.as_mut().and_then(Picking::poll) {
            let saved = paths.iter().map(|path| files::write(path, b"Hello"));
            self.said = match saved.collect::<Result<Vec<()>, _>>() {
                Ok(saved) => format!("Saved {}", saved.len()),
                Err(problem) => problem.to_string(),
            };
            self.saving = None;
        }
        if let Some(task) = &mut self.adding {
            if let Some(sum) = task.poll() {
                (self.adding, self.said) = (None, format!("Sum {sum}"));
            } else {
                self.said = format!("Adding, {:.0} %", task.progress() * 100.0);
            }
        }
        if self.opening.is_some() || self.saving.is_some() || self.adding.is_some() {
            context.request_repaint();
        }
    }

    fn play(&mut self) -> Result<String, String> {
        let devices = audio::devices();
        let device = devices.playback.first().ok_or("No device plays sound")?;
        let wanted = Wanted {
            rate: 48_000,
            buffer: 50.0,
        };
        let mut frame = 0_u32;
        let playing = audio::play(device, wanted, move |samples, format| {
            for frame_samples in samples.chunks_mut(format.channels) {
                let turns = frame as f32 * 440.0 / format.rate as f32;
                frame_samples.fill((turns.fract() * TAU).sin() * 0.2);
                frame = frame.wrapping_add(1);
            }
        })?;
        let rate = playing.format().rate;
        self.playing = Some(playing);
        Ok(format!("Playing at {rate} Hz"))
    }
}

/// A chosen file's name and size.
fn described(path: &PathBuf) -> String {
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    match files::read(path) {
        Ok(contents) => format!("{name}, {} bytes", contents.len()),
        Err(problem) => format!("{name}, {problem}"),
    }
}

/// Adds up the numbers below `count`, a hundred thousand of them a step.
fn adding(count: u64) -> impl FnMut() -> Step<u64> + Send {
    let (mut next, mut sum) = (0, 0);
    move || {
        if next == count {
            return Step::Done(sum);
        }
        let until = (next + 100_000).min(count);
        sum += (next..until).map(std::hint::black_box).sum::<u64>();
        next = until;
        Step::Working(next as f32 / count as f32)
    }
}

impl eframe::App for Services {
    fn ui(&mut self, ui: &mut egui::Ui, _: &mut eframe::Frame) {
        self.arrived(ui.ctx());
        CentralPanel::default().show(ui, |ui| {
            if ui::button(ui, "Open").clicked() {
                self.opening = Some(files::open(
                    &Ask::new("Open").kind("Text", &["txt"]).several(),
                ));
            }
            if ui::button(ui, "Save").clicked() {
                self.saving = Some(files::save(&Ask::new("Save").named("hello.txt")));
            }
            if ui::button(ui, "Add").clicked() {
                self.adding = Some(task::start(adding(500_000_000)));
            }
            if ui::button(ui, "Play").clicked() {
                self.said = self.play().unwrap_or_else(|problem| problem);
            }
            if ui::button(ui, "Stop").clicked() {
                (self.playing, self.said) = (None, "Stopped".to_owned());
            }
            if ui::button(ui, "Forget").clicked() {
                let forgotten = self.store.remove("starts");
                self.said = forgotten.map_or_else(|e| e.to_string(), |()| "Forgotten".to_owned());
            }
            ui::status(ui, "Result", &self.said);
        });
    }
}

fn main() -> Result<(), String> {
    text::install(TOOL, Catalogs::new(&[]));
    let window = app::Window {
        title: "Openware services".to_owned(),
        size: [480.0, 360.0],
        clipboard_shortcuts: true,
    };
    app::run(window, |_| Services::new())
}
