//! Windows only. The web engine is reached through Microsoft's small loader library, which a
//! program built as this one is cannot hold inside itself. So the program carries the library's
//! bytes and puts the file beside itself before the engine is first used, which is when Windows
//! looks for it. The download stays one file.

use std::io;

const NAME: &str = "WebView2Loader.dll";
const LIBRARY: &[u8] = include_bytes!(env!("OPENWARE_WEBVIEW2_LOADER"));

/// Puts the loader library beside the program, unless that very file is there already.
pub fn place() -> io::Result<()> {
    let exe = std::env::current_exe()?;
    let folder = exe
        .parent()
        .ok_or_else(|| io::Error::other("the program has no folder"))?;
    let file = folder.join(NAME);
    if std::fs::read(&file).is_ok_and(|found| found == LIBRARY) {
        return Ok(());
    }
    let fresh = folder.join(format!("{NAME}.{}.new", std::process::id()));
    std::fs::write(&fresh, LIBRARY)?;
    std::fs::rename(&fresh, &file).inspect_err(|_| {
        let _ = std::fs::remove_file(&fresh);
    })
}
