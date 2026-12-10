//! Asking for the Preferences dialog, as Edit > Preferences and Audio Setup > Audio Settings do.

use eframe::egui::{Context, Id};

/// The page the Preferences dialog was asked to open on, by its name: None for the page it showed
/// last.
#[derive(Clone, Copy, Default)]
struct Asked(Option<&'static str>);

fn asked_id() -> Id {
    Id::unique("Preferences asked")
}

/// Asks for the Preferences dialog on the page named `page`, or on the page it showed last.
pub fn open_preferences(context: &Context, page: Option<&'static str>) {
    context.data_mut(|data| data.insert_temp(asked_id(), Asked(page)));
}

/// The page the Preferences dialog was asked to open on, if it was asked for, taking the request:
/// Some(None) for the page it showed last.
pub fn take_asked(context: &Context) -> Option<Option<&'static str>> {
    let asked = context.data_mut(|data| data.remove_temp::<Asked>(asked_id()));
    asked.map(|Asked(page)| page)
}
