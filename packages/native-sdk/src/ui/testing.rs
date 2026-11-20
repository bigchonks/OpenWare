//! A window without a screen for this module's tests: it draws frames and reads the accessibility
//! tree a screen reader, or an acceptance test, would be given.

use egui::accesskit::{Action, ActionRequest, NodeId, Role, Toggled, TreeId};
use egui::{Context, Event, Key, Modifiers, Pos2, RawInput, Rect, Shape, Ui, pos2};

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

    fn run(&self, events: Vec<Event>, mut add: impl FnMut(&mut Ui)) -> egui::FullOutput {
        let input = RawInput {
            screen_rect: Some(Rect::from_min_max(pos2(0.0, 0.0), pos2(1280.0, 800.0))),
            focused: true,
            events,
            ..RawInput::default()
        };
        self.context.run_ui(input, |ui| add(ui))
    }

    /// Draws one frame after `events` and returns its controls.
    pub fn frame(&self, events: Vec<Event>, add: impl FnMut(&mut Ui)) -> Vec<Seen> {
        let mut output = self.run(events, add);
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

    /// Draws one frame after `events` and returns the shapes it painted, groups of shapes
    /// taken apart.
    pub fn paint(&self, events: Vec<Event>, add: impl FnMut(&mut Ui)) -> Vec<Shape> {
        let mut output = self.run(events, add);
        let shapes = std::mem::take(&mut output.shapes);
        output.drop_without_applying_deltas();
        let mut flat = Vec::new();
        for clipped in shapes {
            flatten(clipped.shape, &mut flat);
        }
        flat
    }

    /// Puts the pointer at `at`, holding its button down when `held`, and returns what the
    /// frame after that painted: a control takes its colours from how the pointer met it in
    /// the frame before.
    pub fn point(&self, at: Pos2, held: bool, mut add: impl FnMut(&mut Ui)) -> Vec<Shape> {
        let mut events = vec![Event::PointerMoved(at)];
        if held {
            events.push(Event::PointerButton {
                pos: at,
                button: egui::PointerButton::Primary,
                pressed: true,
                modifiers: Modifiers::NONE,
            });
        }
        self.frame(events, &mut add);
        self.frame(Vec::new(), &mut add);
        self.paint(Vec::new(), &mut add)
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

fn flatten(shape: Shape, flat: &mut Vec<Shape>) {
    match shape {
        Shape::Vec(shapes) => shapes.into_iter().for_each(|shape| flatten(shape, flat)),
        Shape::Noop => {}
        shape => flat.push(shape),
    }
}

/// The rectangle painted exactly over `rect`, as a control's background is. A test fails when
/// there is none.
pub fn rect_at(shapes: &[Shape], rect: Rect) -> egui::epaint::RectShape {
    let close = |a: Pos2, b: Pos2| (a - b).length() < 0.5;
    let found = shapes.iter().find_map(|shape| match shape {
        Shape::Rect(painted)
            if close(painted.rect.min, rect.min) && close(painted.rect.max, rect.max) =>
        {
            Some(painted.clone())
        }
        _ => None,
    });
    found.unwrap_or_else(|| panic!("a rectangle painted over {rect:?}: {shapes:#?}"))
}

/// The colour `text` is painted in. A test fails when it is not painted.
pub fn text_color(shapes: &[Shape], text: &str) -> egui::Color32 {
    let found = shapes.iter().find_map(|shape| match shape {
        Shape::Text(painted) if painted.galley.text() == text => {
            Some(painted.override_text_color.unwrap_or_else(|| {
                let section = painted.galley.job.sections.first();
                section.map_or(painted.fallback_color, |section| section.format.color)
            }))
        }
        _ => None,
    });
    found.unwrap_or_else(|| panic!("the text {text:?} painted: {shapes:#?}"))
}
