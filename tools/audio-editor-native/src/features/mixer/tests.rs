use super::mixer_dialog;
use crate::model::{project::Track, session::Request};
use crate::shared::json::Json;
use eframe::egui::accesskit::{Action, ActionRequest, Node, NodeId, Role, TreeId};
use eframe::egui::{Context, Event, Key, Modifiers, Pos2, RawInput, Rect, vec2};
use std::collections::HashMap;

/// The Mixer of `tracks` drawn headlessly, frame by frame, as the accessibility interface sees it.
struct Mixer {
    context: Context,
    tracks: Vec<Track>,
    nodes: HashMap<NodeId, Node>,
}

impl Mixer {
    fn open(names: &[&str]) -> Mixer {
        let context = Context::default();
        context.enable_accesskit();
        let track = |name: &&str| Track::new(name, 8, vec![vec![0.5; 8]]);
        let tracks = names.iter().map(track).collect();
        let nodes = HashMap::new();
        let mut mixer = Mixer {
            context,
            tracks,
            nodes,
        };
        // The first frame only measures the window.
        mixer.frame(Vec::new());
        mixer.frame(Vec::new());
        mixer
    }

    /// Draws a frame after `events`; then the commands the strips ask for.
    fn frame(&mut self, events: Vec<Event>) -> Vec<Request> {
        let screen = Rect::from_min_size(Pos2::ZERO, vec2(1024.0, 640.0));
        let (screen_rect, mut asked) = (Some(screen), Vec::new());
        let input = RawInput {
            screen_rect,
            events,
            ..RawInput::default()
        };
        let tracks = &self.tracks;
        let mut output = self.context.run_ui(input, |ui| {
            asked = mixer_dialog(ui, tracks, &mut true);
        });
        output.textures_delta.clear();
        let update = output.platform_output.accesskit_update;
        self.nodes = update.into_iter().flat_map(|update| update.nodes).collect();
        asked
    }

    /// The node of `role` named `name`, inside the node `within` when it is given.
    fn find(&self, role: Role, name: &str, within: Option<NodeId>) -> NodeId {
        let inside = |id: &NodeId| within.is_none_or(|group| self.holds(group, *id));
        let named = |node: &Node| node.role() == role && node.label() == Some(name);
        let found = self
            .nodes
            .iter()
            .find(|(id, node)| named(node) && inside(id));
        found.map(|(id, _)| *id).unwrap()
    }

    fn holds(&self, group: NodeId, id: NodeId) -> bool {
        let children = self
            .nodes
            .get(&group)
            .map(Node::children)
            .unwrap_or_default();
        children
            .iter()
            .any(|child| *child == id || self.holds(*child, id))
    }

    /// Asks for `action` on `node`, as the accessibility interface does, then presses `keys`.
    fn act(&mut self, action: Action, node: NodeId, keys: &[Key]) -> Vec<Request> {
        let target_tree = TreeId::ROOT;
        let (target_node, data) = (node, None);
        let request = ActionRequest {
            action,
            target_tree,
            target_node,
            data,
        };
        let mut asked = self.frame(vec![Event::AccessKitActionRequest(request)]);
        for key in keys {
            let press = |pressed| Event::Key {
                key: *key,
                physical_key: None,
                pressed,
                repeat: false,
                modifiers: Modifiers::NONE,
            };
            asked.extend(self.frame(vec![press(true), press(false)]));
        }
        asked
    }
}

fn request(command: &'static str, args: &str) -> Request {
    (command, Json::parse(args).unwrap())
}

#[test]
fn the_dialog_holds_a_strip_per_track_in_project_order() {
    let mixer = Mixer::open(&["tone", "gap"]);
    let dialog = mixer.find(Role::Dialog, "Mixer", None);
    let strips = ["tone", "gap"].map(|name| mixer.find(Role::Group, name, Some(dialog)));
    let x = |id: NodeId| mixer.nodes[&id].bounds().map_or(0.0, |bounds| bounds.x0);
    assert!(x(strips[0]) < x(strips[1]));
    for strip in strips {
        for (role, name) in [(Role::Slider, "Gain"), (Role::Slider, "Pan")] {
            mixer.find(role, name, Some(strip));
        }
        let mute = mixer.find(Role::Button, "Mute", Some(strip));
        assert_ne!(mixer.nodes[&mute].toggled(), Some(true.into()));
        mixer.find(Role::Button, "Solo", Some(strip));
    }
}

#[test]
fn page_down_on_a_strips_gain_lowers_it_by_6_db() {
    let mut mixer = Mixer::open(&["tone"]);
    let gain = mixer.find(Role::Slider, "Gain", None);
    let asked = mixer.act(Action::Focus, gain, &[Key::PageDown]);
    assert_eq!(
        asked,
        [request("track.gain", r#"{"track": 0, "gain": -6}"#)]
    );
    let reading = mixer.nodes[&gain].value().map(str::to_string);
    assert_eq!(reading.as_deref(), Some("+0.0 dB"));
}

#[test]
fn right_and_left_move_the_upright_gain_slider_by_half_a_db() {
    let mut mixer = Mixer::open(&["tone"]);
    let gain = mixer.find(Role::Slider, "Gain", None);
    let asked = mixer.act(Action::Focus, gain, &[Key::ArrowRight]);
    assert_eq!(
        asked,
        [request("track.gain", r#"{"track": 0, "gain": 0.5}"#)]
    );
    mixer.tracks[0].mix.gain = 0.5;
    let asked = mixer.act(Action::Focus, gain, &[Key::ArrowLeft]);
    assert_eq!(asked, [request("track.gain", r#"{"track": 0, "gain": 0}"#)]);
}

#[test]
fn mute_on_a_strip_mutes_its_track_and_reads_as_pressed_once_muted() {
    let mut mixer = Mixer::open(&["tone", "gap"]);
    let strip = mixer.find(Role::Group, "gap", None);
    let mute = mixer.find(Role::Button, "Mute", Some(strip));
    let asked = mixer.act(Action::Click, mute, &[]);
    assert_eq!(asked, [request("track.mute", r#"{"track": 1}"#)]);
    mixer.tracks[1].mix.mute = true;
    mixer.frame(Vec::new());
    let mute = mixer.find(Role::Button, "Mute", Some(strip));
    assert_eq!(mixer.nodes[&mute].toggled(), Some(true.into()));
}

#[test]
fn the_pan_slider_reads_its_side() {
    let mut mixer = Mixer::open(&["tone"]);
    mixer.tracks[0].mix.pan = -50.0;
    mixer.frame(Vec::new());
    let pan = mixer.find(Role::Slider, "Pan", None);
    assert_eq!(mixer.nodes[&pan].value(), Some("50% Left"));
    let asked = mixer.act(Action::Focus, pan, &[Key::ArrowRight]);
    assert_eq!(asked, [request("track.pan", r#"{"track": 0, "pan": -40}"#)]);
}
