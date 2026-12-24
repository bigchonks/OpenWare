//! Openware's file picker, and the files the page holds.

use super::Ask;
use crate::page;
use js_sys::Array;
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::io;
use std::path::{Path, PathBuf};
use std::rc::Rc;
use wasm_bindgen::JsValue;

thread_local! {
    /// The contents behind each path given out or written to.
    static HELD: RefCell<HashMap<PathBuf, Rc<[u8]>>> = RefCell::default();
    static PICKED: Cell<u32> = const { Cell::new(0) };
}

/// The folder of the paths a tool saves to.
const SAVED: &str = "/saved";
/// The folder of what the assistant saves, which goes to it and not to the person.
const ASSISTANT: &str = "/assistant";

pub(super) struct Picking(Rc<RefCell<Option<Vec<PathBuf>>>>);

impl Picking {
    fn of(paths: Vec<PathBuf>) -> Picking {
        Picking(Rc::new(RefCell::new(Some(paths))))
    }

    /// Asks for one more frame when it answers, which shows what the tool made of the answer.
    pub(super) fn poll(&mut self) -> Option<Vec<PathBuf>> {
        let answer = self.0.take();
        if answer.is_some() {
            page::wake();
        }
        answer
    }
}

/// The last part of a name, so a file's name never decides where it is held.
fn plain(name: &str) -> &str {
    let last = name.rsplit(['/', '\\']).next().unwrap_or_default();
    if matches!(last, "" | "." | "..") {
        "file"
    } else {
        last
    }
}

/// A path of its own for each file, so two of the same name stay apart.
pub(super) fn hold(name: &str, contents: Vec<u8>) -> PathBuf {
    let number = PICKED.get();
    PICKED.set(number + 1);
    let path = PathBuf::from(format!("/chosen/{number}")).join(plain(name));
    HELD.with_borrow_mut(|held| held.insert(path.clone(), contents.into()));
    path
}

pub(super) fn open(ask: &Ask) -> Picking {
    let answer = Rc::new(RefCell::new(None));
    let kinds = ask.kinds.iter().filter(|_| ask.any.is_none());
    let extensions = kinds.flat_map(|(_, extensions)| extensions);
    let accept: Array = extensions
        .map(|extension| JsValue::from(format!(".{extension}")))
        .collect();
    let asked = page::call("openFiles", &[accept.into(), ask.several.into()]);
    let waiting = Rc::clone(&answer);
    wasm_bindgen_futures::spawn_local(async move {
        let files = asked
            .await
            .map(|files| Array::from(&files))
            .unwrap_or_default();
        let held = |file: JsValue| {
            let name = page::get(&file, "name").as_string().unwrap_or_default();
            hold(&name, page::bytes_of(&page::get(&file, "data")))
        };
        waiting.replace(Some(files.iter().map(held).collect()));
        page::wake();
    });
    Picking(answer)
}

pub(super) fn save(ask: &Ask) -> Picking {
    Picking::of(vec![Path::new(SAVED).join(plain(&ask.name))])
}

pub(super) fn folder(_ask: &Ask) -> Picking {
    Picking::of(vec![PathBuf::from(SAVED)])
}

pub(super) fn read(path: &Path) -> io::Result<Vec<u8>> {
    let held = HELD.with_borrow(|held| held.get(path).map(|contents| contents.to_vec()));
    held.ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))
}

pub(super) fn write(path: &Path, contents: &[u8]) -> io::Result<()> {
    if !path.starts_with(ASSISTANT) {
        let name = path.file_name().unwrap_or_default().to_string_lossy();
        page::tell("saveFile", &[name.as_ref().into(), page::bytes(contents)]);
    }
    HELD.with_borrow_mut(|held| held.insert(path.to_owned(), contents.into()));
    Ok(())
}

pub(super) fn take(path: &Path) -> Option<Vec<u8>> {
    HELD.with_borrow_mut(|held| held.remove(path))
        .map(|contents| contents.to_vec())
}

pub(super) fn size(path: &Path) -> io::Result<u64> {
    let held = HELD.with_borrow(|held| held.get(path).map(|contents| contents.len() as u64));
    held.ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))
}

pub(super) fn is_folder(path: &Path) -> bool {
    path.starts_with(SAVED) && !HELD.with_borrow(|held| held.contains_key(path))
}

pub(super) fn create_folder(_path: &Path) -> io::Result<()> {
    Ok(())
}

pub(super) fn home() -> PathBuf {
    PathBuf::from(SAVED)
}
