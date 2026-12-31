//! The browser page a tool runs in. The page connects to Openware and puts what the tool may ask of
//! it on `globalThis.openwarePage` before the program starts: plain values, and functions that
//! return promises. packages/tool-sdk/src/native/page.ts is its other side.

use js_sys::{Array, Function, Object, Promise, Reflect, Uint8Array};
use std::future::Future;
use wasm_bindgen::{JsCast, JsValue};
use wasm_bindgen_futures::JsFuture;

/// A value the page put there for the tool.
pub(crate) fn value(name: &str) -> JsValue {
    get(&page(), name)
}

fn page() -> JsValue {
    get(&js_sys::global(), "openwarePage")
}

pub(crate) fn get(object: &JsValue, name: &str) -> JsValue {
    Reflect::get(object, &name.into()).unwrap_or(JsValue::UNDEFINED)
}

/// The language Openware is shown in.
pub(crate) fn language() -> Option<String> {
    get(&page(), "language").as_string()
}

/// The files kept from earlier sessions, which the page read before it started the program.
pub(crate) fn kept() -> Vec<(String, Vec<u8>)> {
    let Some(kept) = get(&page(), "kept").dyn_into::<Object>().ok() else {
        return Vec::new();
    };
    let entry = |pair: JsValue| {
        let pair = Array::from(&pair);
        Some((pair.get(0).as_string()?, bytes_of(&pair.get(1))))
    };
    Object::entries(&kept).iter().filter_map(entry).collect()
}

pub(crate) fn bytes_of(value: &JsValue) -> Vec<u8> {
    Uint8Array::new(value).to_vec()
}

pub(crate) fn bytes(data: &[u8]) -> JsValue {
    Uint8Array::from(data).into()
}

/// What the page's function `name` answers at once, or None when it has no such function.
#[cfg(feature = "audio")]
pub(crate) fn ask(name: &str, arguments: &[JsValue]) -> Option<JsValue> {
    let page = page();
    let function = get(&page, name).dyn_into::<Function>().ok()?;
    let arguments: Array = arguments.iter().collect();
    function.apply(&page, &arguments).ok()
}

/// Calls the page's function `name` and gives what its promise settles with, or why it failed.
pub(crate) fn call(
    name: &str,
    arguments: &[JsValue],
) -> impl Future<Output = Result<JsValue, String>> + use<> {
    let page = page();
    let arguments: Array = arguments.iter().collect();
    let asked = get(&page, name)
        .dyn_into::<Function>()
        .and_then(|function| function.apply(&page, &arguments));
    async move {
        let settled = match asked {
            Ok(promise) => JsFuture::from(Promise::resolve(&promise)).await,
            Err(problem) => Err(problem),
        };
        settled.map_err(|problem| {
            let message = get(&problem, "message").as_string();
            message.unwrap_or_else(|| "The page did not answer".to_owned())
        })
    }
}

/// Calls the page's function `name` with nothing waiting for it.
pub(crate) fn tell(name: &str, arguments: &[JsValue]) {
    let told = call(name, arguments);
    wasm_bindgen_futures::spawn_local(async move {
        let _ = told.await;
    });
}

/// Puts a value where the page finds it.
pub(crate) fn set(name: &str, value: &JsValue) {
    // The page made the object, so it takes any value.
    let _ = Reflect::set(&page(), &name.into(), value);
}

thread_local! {
    static SHOWN: std::cell::RefCell<Option<egui::Context>> = const { std::cell::RefCell::new(None) };
}

/// Has [`wake`] draw this context.
pub(crate) fn wakes(context: &egui::Context) {
    SHOWN.set(Some(context.clone()));
}

/// Draws a frame, so that the tool sees what has arrived from the page.
pub(crate) fn wake() {
    SHOWN.with_borrow(|shown| shown.iter().for_each(egui::Context::request_repaint));
}
