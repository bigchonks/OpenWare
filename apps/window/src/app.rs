//! One browser app in a window of its own. The shell and the app come from the bundle, and the
//! website is reached for accounts and updates alone.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::Value;
use wry::http::Request;

use crate::bundle::Bundle;
use crate::calls::Calls;
use crate::forward;
use crate::handoff::Handoff;
use crate::policy::{self, Opened, Site};
use crate::program::{self, Program};
use crate::serve::{self, Route, Served};
use crate::session::{self, Jar};
use crate::shared::{self, Shared};
use crate::tile::Tile;
use crate::window::{self, Content, Facts, Responder, Signals};

const ICON_SIDE: u32 = 64;
const SIZE: (u32, u32) = (1280, 800);
const LOGOUT: &str = "/api/auth/logout";
const ME: &str = "/api/me";
/// The program looks for a newer version a moment after it opened, and then at this pace.
const FIRST_CHECK: Duration = Duration::from_secs(5);
const NEXT_CHECK: Duration = Duration::from_secs(6 * 60 * 60);

/// What answers the window's requests.
struct Local {
    bundle: Bundle,
    program: Arc<Program>,
    handoff: Arc<Handoff>,
    calls: Calls,
    signals: Signals,
    folder: PathBuf,
    /// The session on each channel's site, read when the channel is first used.
    sessions: Mutex<HashMap<&'static str, Arc<Mutex<Jar>>>>,
}

impl Local {
    fn session(&self) -> Arc<Mutex<Jar>> {
        let channel = self.program.channel().as_str();
        let mut sessions = self
            .sessions
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let kept = sessions.entry(channel).or_insert_with(|| {
            Arc::new(Mutex::new(Jar::load(session::file(&self.folder, channel))))
        });
        Arc::clone(kept)
    }
}

/// Passes an account request on with the Openware app's session, or with the window's own when the
/// Openware app has none for this website.
fn account(site: &str, own: &Mutex<Jar>, request: &Request<Vec<u8>>) -> Served {
    let file = shared::file();
    let Some(shared) = Shared::read(&file, site) else {
        return forward::forward(site, own, request);
    };
    let served = forward::forward(site, &shared, request);
    let path = request.uri().path();
    let user = || serde_json::from_slice::<Value>(&served.body).map(|body| body["user"].is_null());
    // Signing out here signs out of Openware, as signing in there signed in here. A session that
    // the website has ended is of no use to either.
    if (path == LOGOUT && served.status < 300) || (path == ME && matches!(user(), Ok(true))) {
        let _ = std::fs::remove_file(&file);
    }
    served
}

impl Content for Local {
    /// What takes time is answered from a thread of its own.
    fn shell(self: Arc<Self>, token: &str, request: Request<Vec<u8>>, responder: Responder) {
        let manifest = || serve::manifest(&self.bundle, self.program.environment());
        match serve::shell(&self.bundle, manifest, token, &request) {
            Route::Served(served) => responder.answer(served),
            Route::Api => {
                let (site, session) = (self.program.site(), self.session());
                std::thread::spawn(move || {
                    responder.answer(match site {
                        Some(site) => account(&site, &session, &request),
                        None => forward::unavailable(),
                    });
                });
            }
            Route::Program(path) => {
                std::thread::spawn(move || {
                    let files = self.handoff.answer(&path, &request);
                    let served = files.or_else(|| self.calls.answer(&path, &request));
                    responder.answer(served.unwrap_or_else(|| {
                        match program::asked(&path, &request) {
                            Ok(asked) => self.program.answer(asked),
                            Err(refusal) => refusal,
                        }
                    }));
                });
            }
        }
    }

    fn tool(self: Arc<Self>, request: Request<Vec<u8>>, responder: Responder) {
        responder.answer(serve::tool(&self.bundle, &request));
    }

    fn given(&self, files: Vec<PathBuf>) -> bool {
        self.handoff.give(files)
    }

    fn called(&self, asked: Vec<u8>) -> Option<Vec<u8>> {
        self.calls.ask(asked, || self.signals.called())
    }

    fn opened(&self, address: &str) -> (Opened, Option<Site>) {
        let app = &self.bundle.app().id;
        let site = self.program.site().and_then(|site| Site::new(&site, app));
        match &site {
            Some(known) => (known.opened(address), site),
            None => (policy::outside(address), None),
        }
    }

    fn restart(&self) {
        self.program.restart();
    }
}

/// Keeps the app current now and then, without a word when the site cannot be asked.
fn watch_updates(program: &Arc<Program>) {
    let program = Arc::clone(program);
    let _ = std::thread::Builder::new()
        .name("updates".to_owned())
        .spawn(move || {
            std::thread::sleep(FIRST_CHECK);
            loop {
                program.keep_current();
                std::thread::sleep(NEXT_CHECK);
            }
        });
}

/// Opens the window of the app in `bundle`, with `files` for the app to open, and returns when
/// it is closed.
pub fn open(bundle: Bundle, files: Vec<PathBuf>) -> Result<(), String> {
    let app = bundle.app().clone();
    let folder = crate::cli::folder(&app);
    // An app without an icon opens with the system's own.
    let icon = Tile::of(&bundle).map(|tile| tile.rgba(ICON_SIDE));
    let facts = Facts {
        id: app.id.clone(),
        name: app.name.clone(),
        version: app.version.clone(),
        icon: (icon.unwrap_or_default(), ICON_SIDE),
        folder: folder.clone(),
        size: SIZE,
        home: serve::home(&app.id),
    };
    window::open(&facts, files, move |signals: Signals| {
        let (changed, installed) = (signals.clone(), signals.clone());
        let program = Arc::new(Program::new(
            &app,
            &folder,
            move || changed.changed(),
            move || installed.restart(),
        ));
        watch_updates(&program);
        Ok(Arc::new(Local {
            bundle,
            program,
            handoff: Arc::new(Handoff::new(&app.id, &folder)),
            calls: Calls::default(),
            signals,
            folder,
            sessions: Mutex::new(HashMap::new()),
        }))
    })
}
