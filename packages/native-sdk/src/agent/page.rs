//! The tool in a browser page, served to Openware's assistant. The page hands over what the
//! assistant asks as the headless line protocol (packages/tool-sdk/src/native/page.ts), and the
//! tool answers it in the window the person sees, as [`Live`] does for an installed tool.

use crate::{files, page};
use js_sys::{Array, Function};
use serde_json::{Value, json};
use std::cell::RefCell;
use std::path::Path;
use wasm_bindgen::JsValue;
use wasm_bindgen::prelude::Closure;

/// Where a file the assistant saves is written, until the page has taken it.
const SAVED: &str = "/assistant/file";

/// A request of the page, and the function that takes its answer.
struct Request {
    line: String,
    reply: Function,
}

thread_local! {
    static REQUESTS: RefCell<Vec<Request>> = RefCell::default();
}

/// The tool's open window, as Openware's assistant reaches it. A tool makes one beside its session
/// and calls [`Live::pump`] in every frame.
pub struct Live(());

impl Live {
    pub fn new(_tool: &str) -> Self {
        let ask = |line: String, files: Array, reply: Function| {
            let line = with_files(&line, &files);
            REQUESTS.with_borrow_mut(|requests| requests.push(Request { line, reply }));
            page::wake();
        };
        let ask = Closure::<dyn FnMut(String, Array, Function)>::new(ask);
        page::set("ask", &ask.into_js_value());
        Self(())
    }

    /// Answers what the page has asked since the last frame. `answer` is the tool's answer to one
    /// request of the headless line protocol.
    pub fn pump(&mut self, context: &egui::Context, answer: &mut dyn FnMut(&str) -> String) {
        for request in REQUESTS.take() {
            let given = answer(&request.line);
            let saved = files::take(Path::new(SAVED));
            let saved = saved.map_or(JsValue::NULL, |contents| page::bytes(&contents));
            // The page has gone when this fails, and nobody waits for the answer.
            let _ = request.reply.call2(&JsValue::NULL, &given.into(), &saved);
            context.request_repaint();
        }
    }
}

/// The request with the page's files in it as paths, and with the place a save writes to.
fn with_files(line: &str, files: &Array) -> String {
    let mut request: Value = serde_json::from_str(line).unwrap_or_default();
    if request["op"] == "save" {
        request["path"] = SAVED.into();
        return request.to_string();
    }
    let held: Vec<Value> = files
        .iter()
        .map(|file| {
            let name = page::get(&file, "name").as_string().unwrap_or_default();
            let path = files::hold(&name, page::bytes_of(&page::get(&file, "bytes")));
            json!({"name": name, "path": path.to_string_lossy()})
        })
        .collect();
    if !held.is_empty() {
        let holder = if request["op"] == "run" {
            &mut request["args"]
        } else {
            &mut request
        };
        holder["files"] = held.into();
    }
    request.to_string()
}
