//! The Suite app's entry point: the command line when the arguments name one of its modes, the
//! window otherwise.

use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    suite_native::text::install(suite_desktop::ID, suite_native::catalogs!());
    let (mut out, mut errors) = (std::io::stdout(), std::io::stderr());
    if let Some(code) = suite_desktop::cli::run(&args, &mut out, &mut errors) {
        return ExitCode::from(code);
    }
    match suite_desktop::app::run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(_) => ExitCode::FAILURE,
    }
}
