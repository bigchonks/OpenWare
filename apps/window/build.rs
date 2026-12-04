//! Windows builds only. Makes the import library through which the web engine's loader library
//! is loaded when it is first used, not when the program starts, and names the library's file so
//! the program can carry it (src/loader.rs).

use std::error::Error;
use std::path::{Path, PathBuf};
use std::process::Command;

const LIBRARY: &str = "WebView2Loader.dll";
/// What the library offers, as its own table of names lists it.
const NAMES: [&str; 5] = [
    "CompareBrowserVersions",
    "CreateCoreWebView2Environment",
    "CreateCoreWebView2EnvironmentWithOptions",
    "GetAvailableCoreWebView2BrowserVersionString",
    "GetAvailableCoreWebView2BrowserVersionStringWithOptions",
];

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

    let definition = out.join("loader.def");
    std::fs::write(
        &definition,
        format!("LIBRARY {LIBRARY}\nEXPORTS\n{}\n", NAMES.join("\n")),
    )?;
    // The linker takes this library for the name the bindings ask for, before the one they ship.
    let import = out.join(format!("lib{LIBRARY}.a"));
    let tool = var("DLLTOOL").unwrap_or_else(|| "x86_64-w64-mingw32-dlltool".to_owned());
    let made = Command::new(&tool)
        .arg("-d")
        .arg(&definition)
        .arg("-y")
        .arg(&import)
        .status()?;
    if !made.success() {
        return Err(format!("{tool} could not make the import library").into());
    }
    println!("cargo:rustc-link-search=native={}", out.display());
    Ok(())
}
