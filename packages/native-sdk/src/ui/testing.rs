//! A window without a screen for this module's tests: it draws frames and reads the accessibility
//! tree a screen reader, or an acceptance test, would be given.

use egui::accesskit::{Action, ActionRequest, NodeId, Role, Toggled, TreeId};
use egui::{Context, Event, Key, Modifiers, RawInput, Rect, Ui, pos2};

/// A control as the accessibility interface shows it.
#[derive(Clone, Debug)]
pub struct Seen {
    pub id: NodeId,
    pub role: Role,
    pub name: String,
    pub description: String,
    pub pressed: Option<bool>,
    pub value: Option<f64>,
}

pub struct Window {
    pub context: Context,
}

impl Window {
    pub fn new() -> Self {
        let context = Context::default();
        context.enable_accesskit();
        super::install(&context);
        Self { context }
    }

    /// Draws one frame after `events` and returns its controls.
    pub fn frame(&self, events: Vec<Event>, mut add: impl FnMut(&mut Ui)) -> Vec<Seen> {
        let input = RawInput {
            screen_rect: Some(Rect::from_min_max(pos2(0.0, 0.0), pos2(1280.0, 800.0))),
            focused: true,
            events,
            ..RawInput::default()
        };
        let mut output = self.context.run_ui(input, |ui| add(ui));
        let update = output.platform_output.accesskit_update.take();
        // Nothing is painted, so the frame's textures go unused.
        output.drop_without_applying_deltas();
        let nodes = update.map(|update| update.nodes).unwrap_or_default();
        let seen = |(id, node): (NodeId, egui::accesskit::Node)| Seen {
            id,
            role: node.role(),
            name: node.label().unwrap_or_default().to_owned(),
            description: node.description().unwrap_or_default().to_owned(),
            pressed: node.toggled().map(|toggled| toggled == Toggled::True),
            value: node.numeric_value(),
        };
        nodes.into_iter().map(seen).collect()
    }

    /// Draws frames until the layout has settled and returns the controls of the last.
    pub fn show(&self, mut add: impl FnMut(&mut Ui)) -> Vec<Seen> {
        self.frame(Vec::new(), &mut add);
        self.frame(Vec::new(), &mut add)
    }

    /// Does `action` to the control with `role` and `name`, as an assistive tool would, then
    /// draws the frames in which the tool sees it.
    pub fn act(
        &self,
        action: Action,
        (role, name): (Role, &str),
        mut add: impl FnMut(&mut Ui),
    ) -> Vec<Seen> {
        let target = find(&self.show(&mut add), role, name).id;
        let request = ActionRequest {
            action,
            target_tree: TreeId::ROOT,
            target_node: target,
            data: None,
        };
        self.frame(vec![Event::AccessKitActionRequest(request)], &mut add);
        self.frame(Vec::new(), &mut add)
    }

    /// Presses and releases `key`, then draws the frames in which the tool sees it.
    pub fn press(&self, key: Key, mut add: impl FnMut(&mut Ui)) -> Vec<Seen> {
        let event = |pressed| Event::Key {
            key,
            physical_key: None,
            pressed,
            repeat: false,
            modifiers: Modifiers::NONE,
        };
        self.frame(vec![event(true), event(false)], &mut add);
        self.frame(Vec::new(), &mut add)
    }
}

/// The control with `role` and `name`. A test fails when there is none, or more than one.
pub fn find(seen: &[Seen], role: Role, name: &str) -> Seen {
    let found: Vec<_> = seen
        .iter()
        .filter(|control| control.role == role && control.name == name)
        .collect();
    assert_eq!(found.len(), 1, "one {role:?} named {name}: {seen:#?}");
    found[0].clone()
}
