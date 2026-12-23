//! The tool's controls as the browser page gives them to screen readers. egui draws on a canvas, in
//! which a page has no controls, so each change of egui's accessibility tree goes to the page as
//! JSON and the page keeps an element for each control (packages/tool-sdk/src/native/controls.ts).

use egui::accesskit::{Node, NodeId, Orientation, Role, Toggled, TreeUpdate};
use serde_json::{Map, Value, json};
use std::collections::HashMap;

/// The page's roles for AccessKit's. Any other node is left out, its children in its place.
fn role(role: Role) -> Option<&'static str> {
    Some(match role {
        Role::Alert => "alert",
        Role::Button | Role::DefaultButton => "button",
        Role::CheckBox => "checkbox",
        Role::ComboBox => "combobox",
        Role::Dialog => "dialog",
        Role::Group => "group",
        Role::Label => "text",
        Role::Link => "link",
        Role::List => "list",
        Role::ListItem => "listitem",
        Role::ListBox => "listbox",
        Role::ListBoxOption => "option",
        Role::Menu => "menu",
        Role::MenuItem => "menuitem",
        Role::MenuItemCheckBox => "menuitemcheckbox",
        Role::MenuItemRadio => "menuitemradio",
        Role::ProgressIndicator => "progressbar",
        Role::RadioButton => "radio",
        Role::Region => "region",
        Role::Slider => "slider",
        Role::SpinButton => "spinbutton",
        Role::Status => "status",
        Role::Tab => "tab",
        Role::TabList => "tablist",
        Role::TabPanel => "tabpanel",
        Role::TextInput | Role::MultilineTextInput => "textbox",
        Role::Toolbar => "toolbar",
        _ => return None,
    })
}

/// The controls of an update, as nested JSON: `id`, `role`, `name`, `box` in pixels of the canvas,
/// then what the control has of `value`, `text`, `checked`, `disabled` and so on, and `children`.
fn described(update: &TreeUpdate) -> Value {
    let nodes: HashMap<NodeId, &Node> = update.nodes.iter().map(|(id, node)| (*id, node)).collect();
    let root = update.tree.as_ref().map(|tree| tree.root);
    let controls = root.map(|root| within(root, &nodes)).unwrap_or_default();
    json!({ "focus": update.focus.0.to_string(), "controls": controls })
}

/// The controls at a node: itself, or those within it when the page has no role for it.
fn within(id: NodeId, nodes: &HashMap<NodeId, &Node>) -> Vec<Value> {
    let Some(node) = nodes.get(&id).filter(|node| !node.is_hidden()) else {
        return Vec::new();
    };
    let children: Vec<Value> = node
        .children()
        .iter()
        .flat_map(|child| within(*child, nodes))
        .collect();
    match role(node.role()) {
        Some(role) => vec![control(id, node, role, children)],
        None => children,
    }
}

fn control(id: NodeId, node: &Node, role: &str, children: Vec<Value>) -> Value {
    let mut made = Map::new();
    let mut set = |key: &str, value: Value| {
        made.insert(key.to_owned(), value);
    };
    // Identifiers are 64 bits long, more than a number of the page's holds.
    set("id", id.0.to_string().into());
    set("role", role.into());
    if let Some(name) = node
        .label()
        .or_else(|| node.value().filter(|_| role == "text"))
    {
        set("name", name.into());
    }
    if let Some(area) = node.bounds() {
        set(
            "box",
            json!([area.x0, area.y0, area.x1 - area.x0, area.y1 - area.y0]),
        );
    }
    if let Some(text) = node.description() {
        set("text", text.into());
    }
    if let Some(value) = node.value().filter(|_| role != "text") {
        set("value", value.into());
    }
    for (key, number) in [
        ("now", node.numeric_value()),
        ("least", node.min_numeric_value()),
        ("most", node.max_numeric_value()),
    ] {
        if let Some(number) = number {
            set(key, number.into());
        }
    }
    if let Some(toggled) = node.toggled() {
        set(
            "checked",
            match toggled {
                Toggled::True => true.into(),
                Toggled::False => false.into(),
                Toggled::Mixed => "mixed".into(),
            },
        );
    }
    if let Some(selected) = node.is_selected() {
        set("selected", selected.into());
    }
    if let Some(expanded) = node.is_expanded() {
        set("expanded", expanded.into());
    }
    if node.is_disabled() {
        set("disabled", true.into());
    }
    if node.is_modal() {
        set("modal", true.into());
    }
    if node.orientation() == Some(Orientation::Vertical) {
        set("vertical", true.into());
    }
    if !children.is_empty() {
        set("children", children.into());
    }
    Value::Object(made)
}

#[cfg(target_arch = "wasm32")]
pub(crate) use mirror::mirror;

#[cfg(target_arch = "wasm32")]
mod mirror;

#[cfg(test)]
mod tests;
