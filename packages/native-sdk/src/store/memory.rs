//! A store in a browser page: read from memory, written through to the tool's scratch storage.

use crate::page;
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::io;
use std::path::PathBuf;

thread_local! {
    static KEPT: RefCell<BTreeMap<String, Vec<u8>>> = RefCell::new(page::kept().into_iter().collect());
}

/// A page holds one tool, so its store is the page's.
#[derive(Clone, Debug)]
pub(super) struct Place;

impl Place {
    pub(super) fn of(_tool: &str) -> Place {
        Place
    }

    pub(super) fn in_folder(_folder: PathBuf) -> Place {
        Place
    }

    pub(super) fn read(&self, name: &str) -> Option<Vec<u8>> {
        KEPT.with_borrow(|kept| kept.get(name).cloned())
    }

    pub(super) fn write(&self, name: &str, contents: &[u8]) -> io::Result<()> {
        KEPT.with_borrow_mut(|kept| kept.insert(name.to_owned(), contents.to_vec()));
        page::tell("keep", &[name.into(), page::bytes(contents)]);
        Ok(())
    }

    pub(super) fn remove(&self, name: &str) -> io::Result<()> {
        if KEPT.with_borrow_mut(|kept| kept.remove(name)).is_some() {
            page::tell("forget", &[name.into()]);
        }
        Ok(())
    }

    pub(super) fn names(&self) -> Vec<String> {
        KEPT.with_borrow(|kept| kept.keys().cloned().collect())
    }
}
