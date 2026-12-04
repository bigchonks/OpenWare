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

/// What an entry in the application menu says about an app.
#[derive(Clone, Copy, Debug)]
pub struct Entry<'a> {
    pub id: &'a str,
    pub name: &'a str,
    /// The app's program.
    pub file: &'a Path,
    /// An image for the entry. Without one the system shows the program's own icon.
    pub icon: Option<&'a Path>,
    /// Whether the program is the window that shows a browser app.
    pub window: bool,
}

/// The desktop entry of an app. A window is started without files and names the class its
/// window has, so the system shows the entry's icon for it.
pub fn desktop_entry(entry: &Entry) -> String {
    let Entry { id, name, file, .. } = *entry;
    let (name, exec) = (one_line(name), exec(file));
    let files = if entry.window { "" } else { " %F" };
    let mut text = format!(
        "[Desktop Entry]\nType=Application\nName={name}\nExec={exec}{files}\nTerminal=false\nCategories=Utility;\nX-Openware-App={id}\n"
    );
    if let Some(icon) = entry.icon {
        text.push_str(&format!("Icon={}\n", one_line(&icon.to_string_lossy())));
    }
    if entry.window {
        text.push_str(&format!("StartupWMClass=openware-{id}\n"));
    }
    text
}

#[cfg(not(windows))]
fn write(folders: &Folders, entry: &Entry) -> io::Result<String> {
    let name = format!("openware-{}.desktop", entry.id);
    std::fs::create_dir_all(&folders.menu)?;
    std::fs::write(folders.menu.join(&name), desktop_entry(entry))?;
    Ok(name)
}

/// Windows keeps shortcuts in a format of its own, which its scripting host writes. The paths
/// reach the script through the environment, so no path is ever read as script.
#[cfg(windows)]
fn write(folders: &Folders, entry: &Entry) -> io::Result<String> {
    use std::os::windows::process::CommandExt;
    const NO_WINDOW: u32 = 0x0800_0000;
    const SCRIPT: &str = "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:OPENWARE_LINK);\
        $s.TargetPath=$env:OPENWARE_TARGET;$s.WorkingDirectory=$env:OPENWARE_FOLDER;\
        if($env:OPENWARE_ICON){$s.IconLocation=$env:OPENWARE_ICON};$s.Save()";
    let name = format!("{}.lnk", file_name(entry.name));
    std::fs::create_dir_all(&folders.menu)?;
    let mut command = std::process::Command::new("powershell");
    command
        .args(["-NoProfile", "-NonInteractive", "-Command", SCRIPT])
        .env("OPENWARE_LINK", folders.menu.join(&name))
        .env("OPENWARE_TARGET", entry.file)
        .env(
            "OPENWARE_FOLDER",
            entry.file.parent().unwrap_or(Path::new(".")),
        )
        .env_remove("OPENWARE_ICON")
        .creation_flags(NO_WINDOW);
    if let Some(icon) = entry.icon {
        command.env("OPENWARE_ICON", icon);
    }
    if command.status()?.success() {
        Ok(name)
    } else {
        Err(io::Error::other("the shortcut could not be written"))
    }
}

/// Adds the app to the application menu and returns its entry's file name.
pub fn add(folders: &Folders, entry: &Entry) -> io::Result<String> {
    write(folders, entry)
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
        let file = PathBuf::from("/home/a b/$x/50%/wave\"editor");
        let entry = desktop_entry(&Entry {
            id: "wave-editor",
            name: "Wave\neditor",
            file: &file,
            icon: None,
            window: false,
        });
        assert!(entry.contains("\nName=Waveeditor\n"), "{entry}");
        assert!(
            entry.contains("\nExec=\"/home/a b/\\$x/50%%/wave\\\"editor\" %F\n"),
            "{entry}"
        );
        assert_eq!(entry.lines().count(), 7);
    }

    #[test]
    fn a_window_s_entry_has_its_icon_and_its_class_and_takes_no_files() {
        let file = PathBuf::from("/apps/pdf-toolkit/pdf-toolkit");
        let icon = PathBuf::from("/apps/pdf-toolkit/icon\n.png");
        let window = Entry {
            id: "pdf-toolkit",
            name: "PDF toolkit",
            file: &file,
            icon: Some(&icon),
            window: true,
        };
        let entry = desktop_entry(&window);
        assert!(
            entry.contains("\nExec=\"/apps/pdf-toolkit/pdf-toolkit\"\n"),
            "{entry}"
        );
        assert!(
            entry.contains("\nIcon=/apps/pdf-toolkit/icon.png\n"),
            "{entry}"
        );
        assert!(
            entry.ends_with("\nStartupWMClass=openware-pdf-toolkit\n"),
            "{entry}"
        );
        let plain = desktop_entry(&Entry {
            icon: None,
            ..window
        });
        assert!(!plain.contains("Icon="), "{plain}");
        assert_eq!(plain.lines().count(), 8);
    }

    #[cfg(not(windows))]
    #[test]
    fn an_entry_is_added_to_the_menu_folder_and_removed_from_it_only() {
        let root = std::env::temp_dir().join(format!("openware-shortcuts-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let folders = Folders {
            state: root.join("state"),
            apps: root.join("apps"),
            menu: root.join("menu"),
        };
        let file = folders.app_file("wave-editor");
        let wave = Entry {
            id: "wave-editor",
            name: "Wave editor",
            file: &file,
            icon: None,
            window: false,
        };
        let entry = add(&folders, &wave).unwrap();
        assert_eq!(entry, "openware-wave-editor.desktop");
        assert!(folders.menu.join(&entry).is_file());
        std::fs::write(root.join("outside"), "kept").unwrap();
        remove(&folders, "../outside");
        assert!(root.join("outside").is_file());
        remove(&folders, &entry);
        assert!(!folders.menu.join(&entry).exists());
        std::fs::remove_dir_all(&root).unwrap();
    }
}
