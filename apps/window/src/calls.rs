//! What the Openware app's assistant asks of the app in this window. A call arrives from the other
//! program (`openware_native::single`), waits here until the page takes it, and its answer goes
//! back. The bytes are the page's own affair (`apps/shell/src/services/app-link.ts`).

use std::collections::{HashMap, VecDeque};
use std::sync::mpsc::{self, Sender};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use wry::http::{Method, Request};

use crate::serve::Served;

/// The longest a call waits: starting the app, then the longest work of one command.
const WITHIN: Duration = Duration::from_secs(300);
const ID: &str = "X-Call";

#[derive(Default)]
struct State {
    last: u64,
    waiting: VecDeque<(u64, Vec<u8>)>,
    answers: HashMap<u64, Sender<Vec<u8>>>,
}

#[derive(Default)]
pub struct Calls(Mutex<State>);

impl Calls {
    fn state(&self) -> MutexGuard<'_, State> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Leaves a call for the page and waits for its answer. `tell` lets the page know.
    pub fn ask(&self, asked: Vec<u8>, tell: impl FnOnce()) -> Option<Vec<u8>> {
        let (sender, answer) = mpsc::channel();
        let id = {
            let mut state = self.state();
            state.last += 1;
            let id = state.last;
            state.waiting.push_back((id, asked));
            state.answers.insert(id, sender);
            id
        };
        tell();
        let answer = answer.recv_timeout(WITHIN).ok();
        let mut state = self.state();
        state.answers.remove(&id);
        state.waiting.retain(|(waiting, _)| *waiting != id);
        answer
    }

    /// Answers the page, where `path` is what follows `/window/`: `GET calls` gives it the next
    /// call, `POST calls/<id>` takes its answer.
    pub fn answer(&self, path: &str, request: &Request<Vec<u8>>) -> Option<Served> {
        let nothing = Served {
            status: 204,
            headers: Vec::new(),
            body: Vec::new(),
        };
        if path == "calls" && request.method() == Method::GET {
            let Some((id, body)) = self.state().waiting.pop_front() else {
                return Some(nothing);
            };
            let headers = [
                ("Content-Type", "application/octet-stream".to_owned()),
                ("Cache-Control", "no-store".to_owned()),
                (ID, id.to_string()),
            ];
            return Some(Served {
                status: 200,
                headers: headers.map(|(name, value)| (name.to_owned(), value)).into(),
                body,
            });
        }
        let id: u64 = path.strip_prefix("calls/")?.parse().ok()?;
        if request.method() != Method::POST {
            return None;
        }
        if let Some(waiting) = self.state().answers.remove(&id) {
            // The other program may have given up meanwhile.
            let _ = waiting.send(request.body().clone());
        }
        Some(nothing)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;

    fn page(method: &str, body: &[u8]) -> Request<Vec<u8>> {
        let request = Request::builder()
            .method(method)
            .uri("openware://localhost/");
        request.body(body.to_vec()).unwrap()
    }

    #[test]
    fn a_call_waits_for_the_page_and_its_answer_goes_back() {
        let calls = Arc::new(Calls::default());
        assert_eq!(
            calls.answer("calls", &page("GET", b"")).unwrap().status,
            204
        );
        let (told, tells) = mpsc::channel();
        let asking = Arc::clone(&calls);
        let asked =
            std::thread::spawn(move || asking.ask(b"about".to_vec(), || told.send(()).unwrap()));
        tells.recv().unwrap();
        let call = calls.answer("calls", &page("GET", b"")).unwrap();
        assert_eq!(
            (call.body.as_slice(), call.header(ID)),
            (&b"about"[..], Some("1"))
        );
        assert_eq!(
            calls.answer("calls", &page("GET", b"")).unwrap().status,
            204
        );
        assert!(calls.answer("calls/x", &page("POST", b"")).is_none());
        assert_eq!(
            calls
                .answer("calls/9", &page("POST", b"late"))
                .unwrap()
                .status,
            204
        );
        calls
            .answer("calls/1", &page("POST", b"an editor"))
            .unwrap();
        assert_eq!(asked.join().unwrap().unwrap(), b"an editor");
    }
}
