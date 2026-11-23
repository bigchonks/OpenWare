//! An installed app's entry in the system's application menu: the Start menu on Windows, the
//! applications menu elsewhere. An entry that cannot be made never fails an install.

use std::io;
use std::path::Path;

use super::folders::Folders;

/// The characters of `name` a file name may hold on every system, at most 60 of them.
pub fn file_name(name: &str) -> String {
    let allowed = |c: &char| !c.is_control() && !"\\/:*?\"<>|".contains(*c);
    let kept: String = name.chars().filter(allowed).take(60).collect();
    let kept = kept.trim().trim_end_matches('.').to_owned();
    if kept.is_empty() {
        "App".to_owned()
    } else {
        kept
    }
}

/// One line of a desktop entry: a value never runs on into a line of its own.
fn one_line(text: &str) -> String {
    text.chars().filter(|c| !c.is_control()).collect()
}

/// A program's path as the `Exec` line of a desktop entry takes it.
fn exec(file: &Path) -> String {
    let mut quoted = String::from("\"");
    for c in file.to_string_lossy().chars() {
        match c {
            '"' | '`' | '$' | '\\' => {
                quoted.push('\\');
                quoted.push(c);
            }
            '%' => quoted.push_str("%%"),
            c if c.is_control() => {}
            c => quoted.push(c),
        }
    }
    quoted.push('"');
    quoted
}

/// The desktop entry of the app `id`, named `name`, whose program is `file`.
pub fn desktop_entry(id: &str, name: &str, file: &Path) -> String {
    format!(
        "[Desktop Entry]\nType=Application\nName={}\nExec={} %F\nTerminal=false\nCategories=Utility;\nX-Suite-App={id}\n",
        one_line(name),
        exec(file),
    )
}

#[cfg(not(windows))]
fn write(folders: &Folders, id: &str, name: &str, file: &Path) -> io::Result<String> {
    let entry = format!("suite-{id}.desktop");
    std::fs::create_dir_all(&folders.menu)?;
    std::fs::write(folders.menu.join(&entry), desktop_entry(id, name, file))?;
    Ok(entry)
}

/// Windows keeps shortcuts in a format of its own, which its scripting host writes. The paths
/// reach the script through the environment, so no path is ever read as script.
#[cfg(windows)]
fn write(folders: &Folders, _id: &str, name: &str, file: &Path) -> io::Result<String> {
    use std::os::windows::process::CommandExt;
    const NO_WINDOW: u32 = 0x0800_0000;
    const SCRIPT: &str = "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:SUITE_LINK);\
        $s.TargetPath=$env:SUITE_TARGET;$s.WorkingDirectory=$env:SUITE_FOLDER;$s.Save()";
    let entry = format!("{}.lnk", file_name(name));
    std::fs::create_dir_all(&folders.menu)?;
    let done = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-Command", SCRIPT])
        .env("SUITE_LINK", folders.menu.join(&entry))
        .env("SUITE_TARGET", file)
        .env("SUITE_FOLDER", file.parent().unwrap_or(Path::new(".")))
        .creation_flags(NO_WINDOW)
        .status()?;
    if done.success() {
        Ok(entry)
    } else {
        Err(io::Error::other("the shortcut could not be written"))
    }
}

/// Adds the app to the application menu and returns its entry's file name.
pub fn add(folders: &Folders, id: &str, name: &str, file: &Path) -> io::Result<String> {
    write(folders, id, name, file)
}

/// Takes the entry named `entry` out of the application menu. One that is already gone is fine.
pub fn remove(folders: &Folders, entry: &str) {
    // An entry is a file directly in the menu folder, whatever the list of installed apps says.
    if entry == file_name(entry) && entry != "App" {
        let _ = std::fs::remove_file(folders.menu.join(entry));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn a_name_becomes_a_file_name_every_system_takes() {
        assert_eq!(
            file_name("Audio editor (desktop)"),
            "Audio editor (desktop)"
        );
        assert_eq!(file_name("a/b\\c:d*e?f\"g<h>i|j\n"), "abcdefghij");
        assert_eq!(file_name(" .. "), "App");
        assert_eq!(file_name(&"x".repeat(80)).len(), 60);
    }

    #[test]
    fn a_desktop_entry_quotes_the_program_and_keeps_each_value_on_its_line() {
        let entry = desktop_entry(
            "wave-editor",
            "Wave\neditor",
            &PathBuf::from("/home/a b/$x/50%/wave\"editor"),
        );
        assert!(entry.contains("\nName=Waveeditor\n"), "{entry}");
        assert!(
            entry.contains("\nExec=\"/home/a b/\\$x/50%%/wave\\\"editor\" %F\n"),
            "{entry}"
        );
        assert_eq!(entry.lines().count(), 7);
    }

    #[cfg(not(windows))]
    #[test]
    fn an_entry_is_added_to_the_menu_folder_and_removed_from_it_only() {
        let root = std::env::temp_dir().join(format!("suite-shortcuts-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let folders = Folders {
            state: root.join("state"),
            apps: root.join("apps"),
            menu: root.join("menu"),
        };
        let file = folders.app_file("wave-editor");
        let entry = add(&folders, "wave-editor", "Wave editor", &file).unwrap();
        assert_eq!(entry, "suite-wave-editor.desktop");
        assert!(folders.menu.join(&entry).is_file());
        std::fs::write(root.join("outside"), "kept").unwrap();
        remove(&folders, "../outside");
        assert!(root.join("outside").is_file());
        remove(&folders, &entry);
        assert!(!folders.menu.join(&entry).exists());
        std::fs::remove_dir_all(&root).unwrap();
    }
}
