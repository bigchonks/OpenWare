//! Windows builds only. Compiles the functions through which the web engine's loader library is
//! loaded when it is first used (src/loader.c), and names the library's file so the program can
//! carry it (src/loader.rs).

use std::error::Error;
use std::path::{Path, PathBuf};
use std::process::Command;

const LIBRARY: &str = "WebView2Loader.dll";
fn var(name: &str) -> Option<String> {
    println!("cargo:rerun-if-env-changed={name}");
    std::env::var(name).ok().filter(|value| !value.is_empty())
}

/// The library as Microsoft ships it, in the vendored bindings crate.
fn shipped(manifest: &Path) -> PathBuf {
    if let Some(named) = var("OPENWARE_WEBVIEW2_LOADER_DLL") {
        return PathBuf::from(named);
    }
    let vendored = manifest.join("../../target/window-vendor/webview2-com-sys/x64");
    vendored.join(LIBRARY)
}

fn run(command: &mut Command) -> Result<(), Box<dyn Error>> {
    if command.status()?.success() {
        return Ok(());
    }
    Err(format!("{command:?} failed").into())
}

fn main() -> Result<(), Box<dyn Error>> {
    println!("cargo:rerun-if-changed=build.rs");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return Ok(());
    }
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR")?);
    let out = PathBuf::from(std::env::var("OUT_DIR")?);
    let library = shipped(&manifest);
    if !library.is_file() {
        let place = library.display();
        return Err(format!("{place} is missing: run scripts/window-vendor.sh first").into());
    }
    println!("cargo:rerun-if-changed={}", library.display());
    println!(
        "cargo:rustc-env=OPENWARE_WEBVIEW2_LOADER={}",
        library.display()
    );

    let source = manifest.join("src/loader.c");
    println!("cargo:rerun-if-changed={}", source.display());
    let object = out.join("loader.o");
    let compiler = var("OPENWARE_MINGW_CC").unwrap_or_else(|| "x86_64-w64-mingw32-gcc".to_owned());
    run(Command::new(compiler)
        .args(["-c", "-O2", "-Wall", "-Werror", "-o"])
        .args([&object, &source]))?;
    // The linker takes this library for the name the bindings ask for, before the one they ship.
    let archive = out.join(format!("lib{LIBRARY}.a"));
    let _ = std::fs::remove_file(&archive);
    let archiver = var("OPENWARE_MINGW_AR").unwrap_or_else(|| "x86_64-w64-mingw32-ar".to_owned());
    run(Command::new(archiver).arg("rcs").args([&archive, &object]))?;
    println!("cargo:rustc-link-search=native={}", out.display());
    Ok(())
}
