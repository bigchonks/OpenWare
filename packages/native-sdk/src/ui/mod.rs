//! Openware's controls for native tools: one look, and the roles and names the acceptance tests
//! and screen readers find them by. See the crate's README.

mod button;
mod dialog;
mod dropdown;
mod field;
mod form;
mod layout;
#[cfg(test)]
mod look;
mod menu;
#[cfg(test)]
mod testing;
mod theme;
mod toolbar;

pub use button::{
    button, danger_button, icon_button, primary_button, small_icon_button,
    small_toggle_icon_button, toggle_button, toggle_icon_button,
};
pub use dialog::{Choice, Shown, dialog, dialog_buttons, hint, message_dialog, window};
pub use dropdown::{dropdown, language_dropdown};
pub use field::{Number, Slider, TextField, checkbox, radio, text_field};
pub use form::{Form, form};
pub use layout::{
    Notice, empty_state, group, list, notice, progress, region, status, tab_panel, table, tabs,
};
pub use menu::{check_item, icon_menu, menu, menu_bar, menu_item, radio_item, submenu};
pub(crate) use theme::language_changed;
pub use theme::{color, color_of, install, size};
pub use toolbar::{toolbar, toolbars};
