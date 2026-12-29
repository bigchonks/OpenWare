//! The Openware app's window: the launcher, a page of the shell that this program serves from its
//! own file. The page asks the program which apps there are, to install, update, start and remove
//! them, for the account service, and to pass on what the assistant asks of an app's own window.

use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant, UNIX_EPOCH};

use openware_native::text::{t, t_with};
use openware_native::updates::{Channel, Update};
use openware_window::bundle::{Bundle, Problem};
use openware_window::forward::{self, Session as Held};
use openware_window::policy::{self, Opened, Site};
use openware_window::serve::{self, Route, Served};
use openware_window::sign_in::Outcome;
use openware_window::window::{self, Content, Facts, Responder, Signals};
use serde_json::{Value, json};
use wry::http::{HeaderMap, Method, Request};

use crate::model::account::Kept;
use crate::model::folders::Folders;
use crate::model::launch;
use crate::model::link::Links;
use crate::model::rows::Row;
use crate::model::session::{Activity, Own, Session, View};

const ICON: &[u8] = include_bytes!("../assets/logo-128.rgba");
const ICON_SIDE: u32 = 128;
const SIZE: (u32, u32) = (1120, 740);
/// How often the platform is asked again while the window is open.
const REFRESH: Duration = Duration::from_secs(30 * 60);
/// How often it is looked whether an app that has an update was closed.
const TEND: Duration = Duration::from_secs(20);
/// How often it is looked which apps are open.
const LOOK: Duration = Duration::from_millis(1500);
const LOGOUT: &str = "/api/auth/logout";
const ME: &str = "/api/me";

/// The session of the Openware app, as the account service takes it from a program.
struct Bearer(Option<Kept>);

impl Held for Bearer {
    fn header(&self) -> Option<(&'static str, String)> {
        let kept = self.0.as_ref()?;
        Some(("Authorization", kept.authorization()))
    }

    fn answered(&self, _: &HeaderMap) {}
}

struct Hub {
    bundle: Bundle,
    session: Arc<Session>,
    links: Arc<Links>,
    signals: Signals,
}

fn invalid(message: &str) -> Served {
    Served::problem(400, "INVALID_REQUEST", message)
}

fn nothing() -> Served {
    Served {
        status: 204,
        headers: Vec::new(),
        body: Vec::new(),
    }
}

/// A field of the JSON a request carries.
fn field(request: &Request<Vec<u8>>, name: &str) -> Option<Value> {
    let body: Value = serde_json::from_slice(request.body()).ok()?;
    body.get(name).cloned()
}

fn update_json(update: &Update) -> Value {
    let changes: Vec<Value> = update
        .changes
        .iter()
        .map(|change| {
            json!({"version": change.version, "date": change.date,
                "added": change.added, "fixed": change.fixed})
        })
        .collect();
    json!({"version": update.version, "size": update.size,
        "installable": update.installable(), "page": update.page, "changes": changes})
}

/// The program's own state, in the form every desktop window gives its page.
fn state_json(session: &Session) -> Value {
    let view = session.view();
    let (state, available, progress, problem) = match &view.own {
        Own::Current if view.loading => ("checking", None, None, None),
        Own::Current => ("idle", None, None, None),
        Own::Available(update) => ("idle", Some(update), None, None),
        Own::Installing(update, progress) => ("installing", Some(update), Some(progress), None),
        Own::Failed(update, problem) => ("idle", Some(update), None, Some(problem.clone())),
        Own::Ready(_) => ("idle", None, None, None),
    };
    let ready = match &view.own {
        Own::Ready(version) => Some(version),
        _ => None,
    };
    let channels = session.channels().into_iter().map(Channel::as_str);
    json!({
        "app": crate::ID,
        "name": t("app.name"),
        "version": session.version(),
        "site": session.site(),
        "channel": view.preferences.channel.as_str(),
        "channels": channels.collect::<Vec<_>>(),
        "updates": {
            "supported": session.connected(),
            "automatic": view.preferences.automatic,
            "ready": ready,
            "state": state,
            "checked": view.checked.is_some(),
            "available": available.map(update_json),
            "progress": progress.map(|p| json!({"received": p.received, "total": p.total})),
            "problem": problem.or(view.problem),
        },
    })
}

fn app_json(row: &Row, view: &View, folders: &Folders) -> Value {
    let busy = view.busy.get(&row.id).map(|activity| match activity {
        Activity::Installing(p) => {
            json!({"kind": "installing", "received": p.received, "total": p.total})
        }
        Activity::Removing => json!({"kind": "removing"}),
    });
    json!({
        "id": row.id,
        "name": row.name,
        "standing": row.standing.as_str(),
        "installed": row.installed,
        "version": row.version,
        "size": row.size,
        "installable": row.offered,
        "busy": busy,
        "problem": view.failures.get(&row.id),
        "notice": view.notices.get(&row.id),
        "running": view.running.contains(&row.id),
        "assistant": row.standing.on_disk() && Links::allowed(&row.id, &folders.app_file(&row.id)),
    })
}

fn library_json(session: &Session) -> Value {
    let view = session.view();
    let since = view
        .checked
        .and_then(|at| at.duration_since(UNIX_EPOCH).ok());
    json!({
        "apps": view.rows.iter().map(|row| app_json(row, &view, session.folders())).collect::<Vec<_>>(),
        "account": view.account.as_ref().map(|account| account.user.id.clone()),
        "loading": view.loading,
        "problem": view.problem,
        "checked": since.map(|since| u64::try_from(since.as_millis()).unwrap_or_default()),
        "shortcuts": view.preferences.shortcuts,
    })
}

impl Hub {
    /// Runs `work` beside the window. The page hears of what it changes from the session.
    fn beside(&self, work: impl FnOnce(&Session) + Send + 'static) {
        let session = Arc::clone(&self.session);
        std::thread::spawn(move || work(&session));
    }

    /// The apps as the shell reads a release: their names, colours and the files they open. The
    /// launcher starts programs, so there is no build of an app to show.
    fn manifest(&self) -> Served {
        let view = self.session.view();
        let environment = match view.preferences.channel {
            Channel::Stable => "production",
            Channel::Preview => "staging",
        };
        let tools: Vec<Value> = view
            .rows
            .iter()
            .map(|row| {
                let opens = row.listed.as_ref().map(|listed| listed.opens.clone());
                json!({
                    "id": row.id, "name": row.name, "description": row.description,
                    "project": row.project, "opens": opens, "version": row.version,
                    "capabilities": [], "telemetry_events": [], "browser": true,
                    "build": "0".repeat(32), "commit": "0".repeat(40),
                })
            })
            .collect();
        Served::json(
            200,
            &json!({
                "environment": environment, "tools_origin": serve::TOOL_ORIGIN,
                "release": {
                    "id": "launcher", "environment": environment, "tools": tools,
                    "created_at": "1970-01-01T00:00:00.000Z", "commit": "0".repeat(40),
                    "origin": "build", "from": null,
                },
            }),
        )
    }

    /// Passes a call of the assistant on to an app's window and gives its answer.
    fn call(&self, id: &str, request: &Request<Vec<u8>>) -> Served {
        let Some(row) = self.session.row(id).filter(|row| row.standing.on_disk()) else {
            return Served::problem(404, "NOT_FOUND", "That app is not installed");
        };
        let program = self.session.folders().app_file(&row.id);
        if !Links::allowed(&row.id, &program) {
            return Served::problem(403, "FORBIDDEN", "The app lets no assistant in yet");
        }
        Served {
            status: 200,
            headers: vec![
                (
                    "Content-Type".to_owned(),
                    "application/octet-stream".to_owned(),
                ),
                ("Cache-Control".to_owned(), "no-store".to_owned()),
            ],
            body: self.links.ask(&row.id, &program, request.body()),
        }
    }

    /// Passes a request on to the account service with the program's own session.
    fn account(&self, request: &Request<Vec<u8>>) -> Served {
        let path = request.uri().path();
        if path == LOGOUT && request.method() == Method::POST {
            // Without a session there is nothing to end, and the page is signed out all the same.
            let _ = self.session.sign_out();
            return nothing();
        }
        let Some(site) = self.session.site() else {
            return forward::unavailable();
        };
        let held = Bearer(self.session.session_at(&site));
        let served = forward::forward(&site, &held, request);
        if path == ME && held.0.is_some() && served.status == 200 {
            let answer: Value = serde_json::from_slice(&served.body).unwrap_or_default();
            // The session ended elsewhere, as when the account signed this computer out.
            if answer.get("user").is_some_and(Value::is_null) {
                self.session.check_account();
            }
        }
        served
    }

    fn sign_in(&self) {
        let signals = self.signals.clone();
        self.beside(move |session| {
            let outcome = session.sign_in(&mut |_| {});
            signals.signed_in(match outcome {
                Ok(_) => Outcome::Done,
                Err(problem) if problem == t("account.problem.timeout") => Outcome::Timeout,
                Err(_) if session.view().account_problem.is_none() => Outcome::Cancelled,
                Err(_) => Outcome::Failed,
            });
        });
    }

    /// Does what the page asks of one app.
    fn act(&self, action: &str, id: &str) -> Served {
        let Some(row) = self.session.row(id) else {
            return Served::problem(404, "NOT_FOUND", "There is no such app");
        };
        let id = row.id.clone();
        match action {
            // The answer already says that the work has begun, so nobody takes it for done.
            "install" => {
                if let Ok(row) = self.session.begin_install(&id) {
                    self.beside(move |session| {
                        let _ = session.finish_install(&row);
                    });
                }
            }
            "uninstall" => {
                if let Ok(row) = self.session.begin_uninstall(&id) {
                    self.beside(move |session| {
                        let _ = session.finish_uninstall(&row);
                    });
                }
            }
            "agents" => {
                // An app whose folder cannot be written lets nobody in, and the call says so.
                let _ = Links::allow(&id, &self.session.folders().app_file(&id));
            }
            // The command line opens an app that is not installed in the browser. The window does not.
            "start" if row.standing.on_disk() => {
                // Why it did not start is in the library's answer.
                let _ = self.session.start(&id);
            }
            "reveal" => {
                let folder = self.session.folders().app_folder(&id);
                let _ = launch::reveal(&folder);
            }
            _ => {}
        }
        self.library()
    }

    fn library(&self) -> Served {
        Served::json(200, &library_json(&self.session))
    }

    fn state(&self) -> Served {
        Served::json(200, &state_json(&self.session))
    }

    /// Follows another channel: its website has the account, the apps and the updates.
    fn follow(&self, request: &Request<Vec<u8>>) -> Served {
        let named = field(request, "channel");
        let named = named.as_ref().and_then(Value::as_str);
        let Some(channel) = named.and_then(|name| name.parse::<Channel>().ok()) else {
            return invalid("That is no channel");
        };
        if !self.session.channels().contains(&channel) {
            return invalid("This build knows no site for that channel");
        }
        self.session.set_channel(channel);
        self.beside(|session| {
            let _ = session.refresh();
            session.tell_channel();
        });
        self.state()
    }

    /// Answers a request to the program itself, where `path` is what follows `/window/`.
    fn program(&self, path: &str, request: &Request<Vec<u8>>) -> Served {
        let posted = request.method() == Method::POST;
        match (path, posted) {
            ("state", false) => return self.state(),
            ("library", false) => return self.library(),
            (_, false) => {}
            ("updates/check", _) => {
                let _ = self.session.refresh();
                return self.state();
            }
            ("updates/install", _) => {
                let signals = self.signals.clone();
                self.beside(move |session| {
                    if session.update_own() == Ok(true) {
                        signals.restart();
                    }
                });
                return self.state();
            }
            ("updates/automatic", _) => {
                let Some(on) = field(request, "on").and_then(|on| on.as_bool()) else {
                    return invalid("Say whether updates are installed automatically");
                };
                self.session.set_automatic(on);
                self.beside(|session| session.tell_automatic());
                return self.state();
            }
            ("channel", _) => return self.follow(request),
            ("attention", _) => {
                self.signals.attention();
                return nothing();
            }
            ("library/refresh", _) => {
                self.beside(|session| {
                    let _ = session.refresh();
                });
                return self.library();
            }
            ("library/shortcuts", _) => {
                let Some(on) = field(request, "on").and_then(|on| on.as_bool()) else {
                    return invalid("Say whether apps get a menu entry");
                };
                self.session.set_shortcuts(on);
                return self.library();
            }
            (
                "library/install" | "library/uninstall" | "library/start" | "library/reveal"
                | "library/agents",
                _,
            ) => {
                let id = field(request, "id");
                let Some(id) = id.as_ref().and_then(Value::as_str) else {
                    return invalid("Name the app");
                };
                return self.act(path.trim_start_matches("library/"), id);
            }
            ("sign-in", _) => {
                self.sign_in();
                return nothing();
            }
            ("sign-in/again", _) => {
                self.session.reopen_sign_in();
                return nothing();
            }
            ("sign-in/cancel", _) => {
                self.session.cancel_sign_in();
                return nothing();
            }
            _ => {
                if let Some(id) = path.strip_prefix("apps/") {
                    return self.call(id, request);
                }
            }
        }
        Served::problem(404, "NOT_FOUND", "The program has no such answer")
    }
}

impl Content for Hub {
    /// What asks the network or the disk is answered from a thread of its own.
    fn shell(self: Arc<Self>, token: &str, request: Request<Vec<u8>>, responder: Responder) {
        let token = token.to_owned();
        std::thread::spawn(move || {
            let route = serve::shell(&self.bundle, || self.manifest(), &token, &request);
            responder.answer(match route {
                Route::Served(served) => served,
                Route::Api => self.account(&request),
                Route::Program(path) => self.program(&path, &request),
            });
        });
    }

    /// The launcher shows no app, so there is nothing to serve.
    fn tool(self: Arc<Self>, _: Request<Vec<u8>>, responder: Responder) {
        responder.answer(serve::missing(&self.bundle));
    }

    /// The window opens no file by itself: a file is opened from an app.
    fn given(&self, _: Vec<PathBuf>) -> bool {
        false
    }

    fn opened(&self, address: &str) -> (Opened, Option<Site>) {
        (policy::outside(address), None)
    }

    fn restart(&self) {
        self.session.restart_own();
    }
}

/// Keeps what is known of the platform, the account and the open apps current.
fn watch(session: &Arc<Session>) {
    let looking = Arc::clone(session);
    std::thread::spawn(move || {
        loop {
            looking.look();
            std::thread::sleep(LOOK);
        }
    });
    let session = Arc::clone(session);
    std::thread::spawn(move || {
        loop {
            // Without a connection the window shows what is installed, and asks again later.
            let _ = session.refresh();
            session.check_account();
            let asked = Instant::now();
            while asked.elapsed() < REFRESH {
                session.keep_current();
                std::thread::sleep(TEND);
            }
        }
    });
}

fn unreadable(problem: &Problem) -> String {
    match problem {
        Problem::NoApp => t("problem.app"),
        Problem::Damaged(reason) => t_with("problem.damaged", &[("reason", reason)]),
    }
}

/// Opens the window and returns when it is closed.
pub fn run() -> Result<(), String> {
    let bundle = Bundle::of_this_program().map_err(|problem| unreadable(&problem))?;
    let folders = Folders::of_person();
    let facts = Facts {
        id: crate::ID.to_owned(),
        name: t("app.name"),
        version: openware_native::version().to_owned(),
        icon: Some((ICON.to_vec(), ICON_SIDE)),
        folder: folders.state.clone(),
        size: SIZE,
        home: format!("{}/", serve::SHELL_ORIGIN),
    };
    window::open(&facts, Vec::new(), move |signals| {
        let woken = signals.clone();
        let links = Arc::new(Links::new(&folders.state));
        let session = Arc::new(Session::open(folders, move || woken.changed()));
        watch(&session);
        Ok(Arc::new(Hub {
            bundle,
            session,
            links,
            signals,
        }))
    })
}
