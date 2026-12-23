//! What a tool keeps between sessions: its settings and unsaved work, as small named files. The
//! desktop keeps them in a folder of the tool's own. In a browser the page reads them all before
//! the tool starts and writes each change to the tool's scratch storage, so reading never waits.

use std::io;

#[cfg(not(target_arch = "wasm32"))]
use disk as place;
#[cfg(target_arch = "wasm32")]
use memory as place;

#[cfg(not(target_arch = "wasm32"))]
mod disk;
#[cfg(target_arch = "wasm32")]
mod memory;

/// A tool's kept files. A name is letters, digits, `-`, `_` and `.`, such as `settings.json`, and
/// does not begin with a dot.
#[derive(Clone, Debug)]
pub struct Store(place::Place);

impl Store {
    /// What the tool with this id keeps.
    pub fn of(tool: &str) -> Store {
        Store(place::Place::of(tool))
    }

    /// A store in `folder`, which the person chose for the tool's work or a test made. A browser has
    /// no folders, so there it is the tool's own store.
    pub fn in_folder(folder: impl Into<std::path::PathBuf>) -> Store {
        Store(place::Place::in_folder(folder.into()))
    }

    /// The file's contents, or None when nothing is kept under the name.
    pub fn read(&self, name: &str) -> Option<Vec<u8>> {
        valid(name).then(|| self.0.read(name)).flatten()
    }

    /// Keeps `contents` under the name in place of what was there. A file cut short by a crash is
    /// never left behind.
    pub fn write(&self, name: &str, contents: &[u8]) -> io::Result<()> {
        if !valid(name) {
            let message = format!("{name} is not a name a store can keep");
            return Err(io::Error::new(io::ErrorKind::InvalidInput, message));
        }
        self.0.write(name, contents)
    }

    /// Forgets the file. One that is not there is already forgotten.
    pub fn remove(&self, name: &str) -> io::Result<()> {
        if valid(name) {
            self.0.remove(name)
        } else {
            Ok(())
        }
    }

    /// The names of everything kept, in order.
    pub fn names(&self) -> Vec<String> {
        let mut names = self.0.names();
        names.retain(|name| valid(name));
        names.sort();
        names
    }
}

fn valid(name: &str) -> bool {
    let allowed = |byte: u8| byte.is_ascii_alphanumeric() || b"-_.".contains(&byte);
    (1..=100).contains(&name.len()) && !name.starts_with('.') && name.bytes().all(allowed)
}

#[cfg(test)]
mod tests;
