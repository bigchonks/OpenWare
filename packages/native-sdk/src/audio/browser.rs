//! Recording in a browser page, which Openware does for it: the page has no microphone of its own
//! (packages/tool-sdk/src/native/page.ts).

use super::{Format, Heard, Problem, Wanted};
use crate::page;
use js_sys::{Array, Float32Array, Function};
use std::cell::Cell;
use std::rc::Rc;
use std::time::Duration;
use wasm_bindgen::prelude::Closure;
use wasm_bindgen::{JsCast, JsValue};

/// Openware gives every microphone's sound in two channels.
const CHANNELS: usize = 2;

/// The names of the microphones there are now.
pub(super) fn devices() -> Vec<String> {
    let names = page::get(&page::value("microphones"), "names");
    let names = names.dyn_into::<Array>().unwrap_or_default();
    names.iter().filter_map(|name| name.as_string()).collect()
}

/// The rate the browser hears at, whatever a tool would like.
fn rate() -> Option<u32> {
    let rate = page::get(&page::value("microphones"), "rate").as_f64()?;
    Some(rate as u32)
}

pub(super) struct Stream {
    format: Format,
    started: Rc<Cell<bool>>,
    problem: Rc<Cell<Option<Problem>>>,
    stop: Function,
    /// What the page calls, which has to last as long as it may.
    _heard: Closure<dyn FnMut(Float32Array, f64)>,
    _ended: Closure<dyn FnMut(String)>,
}

pub(super) fn record(
    device: &str,
    _wanted: Wanted,
    mut hear: impl FnMut(Heard<'_>, Format) + Send + 'static,
) -> Result<Stream, String> {
    const NONE: &str = "This page does not record";
    let format = Format {
        rate: rate().ok_or(NONE)?,
        channels: CHANNELS,
    };
    let (started, problem) = (Rc::new(Cell::new(false)), Rc::new(Cell::new(None)));
    let hears = Rc::clone(&started);
    let heard = Closure::new(move |samples: Float32Array, at: f64| {
        let samples = &samples.to_vec();
        let at = Duration::from_secs_f64(at.max(0.0));
        hear(Heard { samples, at }, format);
        if !hears.replace(true) {
            page::wake();
        }
    });
    let ends = Rc::clone(&problem);
    let ended = Closure::new(move |why: String| {
        ends.set(Some(match why.as_str() {
            "refused" => Problem::Refused,
            "missing" => Problem::Missing,
            _ => Problem::Lost,
        }));
        page::wake();
    });
    let told: [JsValue; 3] = [
        device.into(),
        heard.as_ref().clone(),
        ended.as_ref().clone(),
    ];
    let stop = page::ask("record", &told).ok_or(NONE)?;
    Ok(Stream {
        format,
        started,
        problem,
        stop: stop.dyn_into().map_err(|_| NONE)?,
        _heard: heard,
        _ended: ended,
    })
}

impl Stream {
    pub(super) fn format(&self) -> Format {
        self.format
    }

    pub(super) fn started(&self) -> bool {
        self.started.get()
    }

    pub(super) fn problem(&self) -> Option<Problem> {
        self.problem.get()
    }
}

impl Drop for Stream {
    fn drop(&mut self) {
        // The page only stops listening here, and has no problem to tell of.
        let _ = self.stop.call0(&JsValue::UNDEFINED);
    }
}
