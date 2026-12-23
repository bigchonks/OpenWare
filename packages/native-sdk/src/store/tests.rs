use super::Store;
use std::fs;
use std::path::PathBuf;

/// A folder of the test's own, removed with it.
struct Folder(PathBuf);

impl Folder {
    fn new(test: &str) -> Folder {
        let name = format!("openware-store-{test}-{}", std::process::id());
        Folder(std::env::temp_dir().join(name))
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn a_store_gives_back_what_it_keeps() {
    let folder = Folder::new("keeps");
    let store = Store::in_folder(&folder.0);
    assert_eq!((store.read("settings.json"), store.names()), (None, vec![]));
    store.write("settings.json", b"one").unwrap();
    store.write("settings.json", b"two").unwrap();
    store.write("project-1", b"").unwrap();
    let again = Store::in_folder(&folder.0);
    assert_eq!(again.read("settings.json").as_deref(), Some(&b"two"[..]));
    assert_eq!(again.names(), ["project-1", "settings.json"]);
    again.remove("settings.json").unwrap();
    again.remove("settings.json").unwrap();
    assert_eq!(store.names(), ["project-1"]);
    assert_eq!(
        fs::read_dir(&folder.0).unwrap().count(),
        1,
        "nothing half written is left"
    );
}

#[test]
fn a_name_cannot_leave_the_store() {
    let folder = Folder::new("names");
    let store = Store::in_folder(folder.0.join("inside"));
    fs::create_dir_all(&folder.0).unwrap();
    fs::write(folder.0.join("outside"), "secret").unwrap();
    for name in ["../outside", "a/b", "a\\b", "", ".", "..", ".hidden", "C:x"] {
        assert!(store.write(name, b"x").is_err(), "{name}");
        assert_eq!(store.read(name), None, "{name}");
        store.remove(name).unwrap();
    }
    assert!(folder.0.join("outside").is_file());
}
