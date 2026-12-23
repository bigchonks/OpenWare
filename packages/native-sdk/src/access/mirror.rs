//! Carries the tree to the page, and what a screen reader asks of a control back to egui.

use crate::page;
use egui::accesskit::{Action, ActionData, ActionRequest, NodeId, TreeId};
use egui::{Context, Event, FullOutput, Plugin, RawInput};
use std::sync::{Arc, Mutex, PoisonError};
use wasm_bindgen::JsValue;
use wasm_bindgen::closure::Closure;

type Asked = Arc<Mutex<Vec<ActionRequest>>>;

struct Mirror {
    told: String,
    asked: Asked,
}

/// Mirrors the controls of everything this context shows.
pub(crate) fn mirror(context: &Context) {
    let asked = Asked::default();
    context.enable_accesskit();
    page::wakes(context);
    context.add_plugin(Mirror {
        told: String::new(),
        asked: Arc::clone(&asked),
    });
    let context = context.clone();
    let act = move |id: String, action: String, value: JsValue| {
        if let Some(request) = request(&id, &action, &value) {
            let mut asked = asked.lock().unwrap_or_else(PoisonError::into_inner);
            asked.push(request);
            context.request_repaint();
        }
    };
    let act = Closure::<dyn FnMut(String, String, JsValue)>::new(act);
    page::set("act", &act.into_js_value());
}

fn request(id: &str, action: &str, value: &JsValue) -> Option<ActionRequest> {
    let (action, data) = match action {
        "click" => (Action::Click, None),
        "focus" => (Action::Focus, None),
        "increment" => (Action::Increment, None),
        "decrement" => (Action::Decrement, None),
        "set" => {
            let number = value.as_f64().map(ActionData::NumericValue);
            let text = || value.as_string().map(|text| ActionData::Value(text.into()));
            (Action::SetValue, Some(number.or_else(text)?))
        }
        _ => return None,
    };
    Some(ActionRequest {
        action,
        target_tree: TreeId::ROOT,
        target_node: NodeId(id.parse().ok()?),
        data,
    })
}

impl Plugin for Mirror {
    fn debug_name(&self) -> &'static str {
        "openware page controls"
    }

    fn input_hook(&mut self, _: &Context, input: &mut RawInput) {
        let mut asked = self.asked.lock().unwrap_or_else(PoisonError::into_inner);
        let events = asked.drain(..).map(Event::AccessKitActionRequest);
        input.events.extend(events);
    }

    fn output_hook(&mut self, _: &Context, output: &mut FullOutput) {
        let Some(update) = output.platform_output.accesskit_update.take() else {
            return;
        };
        let controls = super::described(&update).to_string();
        if controls != self.told {
            page::tell("showControls", &[controls.as_str().into()]);
            self.told = controls;
        }
    }
}
