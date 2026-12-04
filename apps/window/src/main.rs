//! The desktop version of a browser app: the app in a window of its own, without a connection.

fn main() -> std::process::ExitCode {
    openware_native::text::install(openware_window::ID, openware_native::catalogs!());
    openware_window::cli::run(std::env::args().skip(1).collect())
}
