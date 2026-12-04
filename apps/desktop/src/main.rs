//! The Openware app's entry point: the command line when the arguments name one of its modes, the
//! window otherwise.

use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    openware_native::text::install(openware_desktop::ID, openware_native::catalogs!());
    let (mut out, mut errors) = (std::io::stdout(), std::io::stderr());
    if let Some(code) = openware_desktop::cli::run(&args, &mut out, &mut errors) {
        return ExitCode::from(code);
    }
    match openware_desktop::app::run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(_) => ExitCode::FAILURE,
    }
}
