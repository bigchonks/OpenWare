//! A window with the system's web engine in it, whose pages this program serves. The engine asks
//! the program for the shell and for the apps, and reaches the website only through the program.
//! What is shown is a [`Content`]: one app (`crate::app`), or the Openware app (`apps/desktop`).

use std::borrow::Cow;
#[cfg(target_os = "linux")]
use std::path::Path;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use openware_native::single::{self, Claim};
use openware_native::text::{t, t_with};
use serde_json::json;
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
use tao::window::{Icon, UserAttentionType, Window, WindowBuilder};
use wry::http::{Request, Response};
use wry::{
    NewWindowResponse, PageLoadEvent, RequestAsyncResponder, WebContext, WebView, WebViewBuilder,
};

use crate::browser;
use crate::place::{self, Placement};
use crate::policy::{self, Opened, Site};
use crate::serve::{self, Served};
use crate::sign_in::{self, Outcome, Waiting};

/// The website's dark background, shown until the page has drawn.
const BACKGROUND: (u8, u8, u8, u8) = (12, 13, 18, 255);
/// How long the program stays after its window closed. The web engine writes what a page stored
/// a moment after the page stored it, and a program that ends at once loses the last of it.
const SETTLE: Duration = Duration::from_millis(1500);
/// Debug builds let a test drive the window of the app this names through the web engine's
/// automation. The apps it starts are not driven.
const AUTOMATION: &str = "OPENWARE_WINDOW_AUTOMATION";
const STATE_CHANGED: &str = "window.dispatchEvent(new Event('openware-window-state'));";
const CALLS_WAIT: &str = "window.dispatchEvent(new Event('openware-window-calls'));";
const FILES_WAIT: &str = "window.dispatchEvent(new Event('openware-window-files'));";

/// What a window is and where it keeps its things.
#[derive(Clone, Debug)]
pub struct Facts {
    /// The app's id on the platform.
    pub id: String,
    /// The window's title.
    pub name: String,
    pub version: String,
    /// The window's icon: a square of RGBA pixels and its side. Without one it has the system's own.
    pub icon: Option<(Vec<u8>, u32)>,
    /// The folder of the engine's data, the window's size and the claim to be the only one.
    pub folder: PathBuf,
    /// The window's size the first time.
    pub size: (u32, u32),
    /// The address the window opens at.
    pub home: String,
}

/// Tells the window things from any thread.
#[derive(Clone)]
pub struct Signals(Arc<Mutex<EventLoopProxy<Signal>>>);

impl Signals {
    fn send(&self, signal: Signal) {
        if let Ok(proxy) = self.0.lock() {
            send(&proxy, signal);
        }
    }

    /// What the program says of itself changed, and the page should ask again.
    pub fn changed(&self) {
        self.send(Signal::Changed);
    }

    /// Another program asked the page something, and waits.
    pub fn called(&self) {
        self.send(Signal::Called);
    }

    /// The page asks the person something while another window may cover this one.
    pub fn attention(&self) {
        self.send(Signal::Attention);
    }

    /// An update is installed: the new version takes this one's place.
    pub fn restart(&self) {
        self.send(Signal::Restart);
    }

    /// How a sign-in ended that the program made for the page.
    pub fn signed_in(&self, outcome: Outcome) {
        self.send(Signal::SignIn(outcome));
    }
}

/// What answers a request, now or later from another thread.
pub struct Responder(RequestAsyncResponder);

impl Responder {
    pub fn answer(self, served: Served) {
        self.0.respond(response(served));
    }
}

/// What a window shows: its answers to the engine's requests, and what its page asks for.
pub trait Content: Send + Sync + 'static {
    /// Answers a request to the shell's origin. `token` marks the top page's own requests.
    fn shell(self: Arc<Self>, token: &str, request: Request<Vec<u8>>, responder: Responder);
    /// Answers a request to the apps' origin.
    fn tool(self: Arc<Self>, request: Request<Vec<u8>>, responder: Responder);
    /// Takes files given to another start of the program. True when the page should hear of it.
    fn given(&self, files: Vec<PathBuf>) -> bool;
    /// Answers what another program of the person's asks of the open window, on a thread of its
    /// own. None when there is no answer.
    fn called(&self, _asked: Vec<u8>) -> Option<Vec<u8>> {
        None
    }
    /// Where the page's request for a new window at `address` goes.
    fn opened(&self, address: &str) -> (Opened, Option<Site>);
    /// Starts the installed version in this one's place. Returns only when that did not work.
    fn restart(&self);
}

enum Signal {
    /// The person is asked something: the system marks the window until they turn to it.
    Attention,
    /// Another start of the same app asks for this window.
    Show,
    /// Files were given to the app, and wait for the page.
    Files,
    /// The page closed its window.
    #[cfg(target_os = "linux")]
    Close,
    /// Another program's call waits for the page.
    Called,
    /// The page asked for a new window at this address.
    Opened(String),
    SignIn(Outcome),
    /// The top page set out for this address, which is none of the app's, and was held back.
    Leaving(String),
    /// The top page has left the app for this address.
    Left(String),
    /// What the program says of itself changed.
    Changed,
    /// An update is installed: the new version takes this one's place.
    Restart,
}

fn send(proxy: &EventLoopProxy<Signal>, signal: Signal) {
    let _ = proxy.send_event(signal);
}

fn token() -> Option<String> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).ok()?;
    Some(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

/// What the page is told before any of its scripts run: that it is in a desktop window, for
/// which app, and the token that marks its own requests to the program.
fn introduction(facts: &Facts, token: &str) -> String {
    let about = json!({"app": facts.id, "version": facts.version, "token": token});
    format!(
        "Object.defineProperty(window,'openwareWindow',{{value:Object.freeze({about}),writable:false,configurable:false}});"
    )
}

fn told(outcome: &Outcome) -> String {
    let detail = match outcome {
        Outcome::Code(code) => json!({"code": code}),
        Outcome::Done => json!({"done": true}),
        Outcome::Cancelled => json!({"error": "cancelled"}),
        Outcome::Timeout => json!({"error": "timeout"}),
        Outcome::Failed => json!({"error": "failed"}),
    };
    format!("window.dispatchEvent(new CustomEvent('openware-window-sign-in',{{detail:{detail}}}));")
}

fn response(served: Served) -> Response<Cow<'static, [u8]>> {
    let mut response = Response::builder().status(served.status);
    for (name, value) in &served.headers {
        response = response.header(name.as_str(), value.as_str());
    }
    response.body(Cow::Owned(served.body)).unwrap_or_else(|_| {
        let mut failed = Response::new(Cow::Borrowed(&[][..]));
        *failed.status_mut() = wry::http::StatusCode::INTERNAL_SERVER_ERROR;
        failed
    })
}

#[cfg(target_os = "linux")]
fn destination(window: &gtk::ApplicationWindow, suggested: &Path) -> Option<PathBuf> {
    use gtk::prelude::*;
    if cfg!(debug_assertions)
        && let Some(folder) =
            std::env::var_os("OPENWARE_WINDOW_DOWNLOADS").filter(|f| !f.is_empty())
    {
        return Some(PathBuf::from(folder).join(suggested.file_name()?));
    }
    let chooser = gtk::FileChooserNative::new(
        Some(&t("save.title")),
        Some(window),
        gtk::FileChooserAction::Save,
        None,
        None,
    );
    chooser.set_do_overwrite_confirmation(true);
    if let Some(folder) = suggested.parent() {
        chooser.set_current_folder(folder);
    }
    if let Some(name) = suggested.file_name() {
        chooser.set_current_name(&name.to_string_lossy());
    }
    let chosen = (chooser.run() == gtk::ResponseType::Accept).then(|| chooser.filename());
    chooser.destroy();
    chosen.flatten()
}

fn icon(facts: &Facts) -> Option<Icon> {
    let (pixels, side) = facts.icon.as_ref()?;
    Icon::from_rgba(pixels.clone(), *side, *side).ok()
}

fn window_builder(facts: &Facts, placement: Placement) -> WindowBuilder {
    let (least_width, least_height) = place::smallest();
    let builder = WindowBuilder::new()
        .with_title(&facts.name)
        .with_inner_size(LogicalSize::new(placement.width, placement.height))
        .with_min_inner_size(LogicalSize::new(least_width, least_height))
        .with_maximized(placement.maximized)
        .with_window_icon(icon(facts));
    #[cfg(windows)]
    let builder = {
        use tao::platform::windows::WindowBuilderExtWindows;
        builder.with_taskbar_icon(icon(facts))
    };
    builder
}

fn web_view(
    content: &Arc<impl Content>,
    facts: &Facts,
    window: &Window,
    context: &mut WebContext,
    proxy: &EventLoopProxy<Signal>,
) -> wry::Result<WebView> {
    let (opened, loading) = (proxy.clone(), proxy.clone());
    let marked = token().ok_or_else(|| {
        wry::Error::Io(std::io::Error::other(
            "this computer gives no random numbers",
        ))
    })?;
    let introduced = introduction(facts, &marked);
    let (shell, tool) = (Arc::clone(content), Arc::clone(content));
    let builder = WebViewBuilder::new_with_web_context(context)
        .with_asynchronous_custom_protocol(
            serve::SHELL_SCHEME.to_owned(),
            move |_, request, responder| {
                Arc::clone(&shell).shell(&marked, request, Responder(responder));
            },
        )
        .with_asynchronous_custom_protocol(
            serve::TOOL_SCHEME.to_owned(),
            move |_, request, responder| {
                Arc::clone(&tool).tool(request, Responder(responder));
            },
        )
        .with_url(&facts.home)
        .with_initialization_script_for_main_only(introduced, true)
        .with_background_color(BACKGROUND)
        .with_devtools(cfg!(debug_assertions))
        .with_new_window_req_handler(move |address, _| {
            send(&opened, Signal::Opened(address));
            NewWindowResponse::Deny
        })
        .with_on_page_load_handler(move |event, address| {
            let left = address != "about:blank" && !serve::is_shell_page(&address);
            if matches!(event, PageLoadEvent::Started) && left {
                send(&loading, Signal::Left(address));
            }
        });
    #[cfg(windows)]
    {
        use wry::WebViewBuilderExtWindows;
        // Windows calls this for the top page alone, so a page elsewhere never starts to load.
        let leaving = proxy.clone();
        let builder = builder
            .with_https_scheme(true)
            .with_navigation_handler(move |address| {
                let stays = address == "about:blank" || serve::is_shell_page(&address);
                if !stays {
                    send(&leaving, Signal::Leaving(address));
                }
                stays
            });
        builder.build(window)
    }
    #[cfg(target_os = "linux")]
    {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        let parent = window.gtk_window().clone();
        let builder = builder.with_download_started_handler(move |_, file| {
            destination(&parent, file).is_some_and(|chosen| {
                *file = chosen;
                true
            })
        });
        let Some(inside) = window.default_vbox() else {
            return Err(wry::Error::MessageSender);
        };
        let view = builder.build_gtk(inside)?;
        let closed = proxy.clone();
        {
            use webkit2gtk::{SettingsExt, WebViewExt};
            use wry::WebViewExtUnix;
            let engine = view.webview();
            // The page asks for a new window when a sign-in starts, which need not be at a click.
            if let Some(settings) = WebViewExt::settings(&engine) {
                settings.set_javascript_can_open_windows_automatically(true);
            }
            engine.connect_close(move |_| send(&closed, Signal::Close));
            // The engine names the frame of a load only once the answer is there. A page from
            // elsewhere that would take the app's place is stopped then, before it does.
            let leaving = proxy.clone();
            engine.connect_decide_policy(move |_, decision, kind| {
                use gtk::glib::object::Cast;
                use webkit2gtk::{
                    PolicyDecisionExt, PolicyDecisionType, ResponsePolicyDecision,
                    ResponsePolicyDecisionExt, URIRequestExt,
                };
                let answered = (kind == PolicyDecisionType::Response)
                    .then(|| decision.downcast_ref::<ResponsePolicyDecision>())
                    .flatten()
                    .filter(|answered| answered.is_main_frame_main_resource());
                let address = answered
                    .and_then(ResponsePolicyDecisionExt::request)
                    .and_then(|request| request.uri());
                match address {
                    Some(address)
                        if address != "about:blank" && !serve::is_shell_page(&address) =>
                    {
                        decision.ignore();
                        send(&leaving, Signal::Leaving(address.into()));
                        true
                    }
                    _ => false,
                }
            });
        }
        Ok(view)
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    builder.build(window)
}

fn show(window: &Window) {
    window.set_visible(true);
    window.set_minimized(false);
    window.set_focus();
}

fn engine_problem(error: &dyn std::fmt::Display) -> String {
    if cfg!(windows) {
        t("problem.webview2")
    } else {
        t_with("problem.engine", &[("reason", error)])
    }
}

/// Opens the window and returns when it is closed. `make` gives what it shows, once there is a
/// window to signal. A second start of the same program gives the first one its `files`, shows
/// that window and returns at once.
pub fn open<C: Content>(
    facts: &Facts,
    files: Vec<PathBuf>,
    make: impl FnOnce(Signals) -> Result<Arc<C>, String>,
) -> Result<(), String> {
    let (facts, folder) = (facts.clone(), facts.folder.clone());

    #[cfg(target_os = "linux")]
    gtk::glib::set_prgname(Some(match facts.id.as_str() {
        "openware" => "openware".to_owned(),
        id => format!("openware-{id}"),
    }));
    let event_loop = EventLoopBuilder::<Signal>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let signals = Signals(Arc::new(Mutex::new(proxy.clone())));
    let shown: Arc<OnceLock<Arc<C>>> = Arc::default();
    let claim = {
        let (folder, signals, shown) = (folder.clone(), signals.clone(), Arc::clone(&shown));
        move |files: &[PathBuf]| {
            let (signals, given_to, asked_of) =
                (signals.clone(), Arc::clone(&shown), Arc::clone(&shown));
            let started = move |given| {
                if given_to.get().is_some_and(|content| content.given(given)) {
                    signals.send(Signal::Files);
                }
                signals.send(Signal::Show);
            };
            single::claim_answering(&folder, files, started, move |asked| {
                asked_of.get()?.called(asked)
            })
        }
    };
    let mut first = match claim(&files) {
        Ok(Claim::Second) => return Ok(()),
        Ok(Claim::First(first)) => Some(first),
        // A folder that cannot be written still shows the app, in a window of its own.
        Err(_) => None,
    };

    #[cfg(windows)]
    crate::loader::place().map_err(|error| engine_problem(&error))?;
    let content = make(signals)?;
    content.given(files);
    let _ = shown.set(Arc::clone(&content));
    let mut placement = place::load(&folder, facts.size);
    let window = window_builder(&facts, placement)
        .build(&event_loop)
        .map_err(|error| t_with("problem.engine", &[("reason", &error)]))?;
    let mut context = WebContext::new(Some(folder.join("profile")));
    if cfg!(debug_assertions) && std::env::var_os(AUTOMATION).is_some_and(|app| app == *facts.id) {
        context.set_allows_automation(true);
    }
    let view = web_view(&content, &facts, &window, &mut context, &proxy)
        .map_err(|error| engine_problem(&error))?;

    let mut waiting: Option<Waiting> = None;
    let mut ending: Option<Instant> = None;
    let mut restarting = false;
    event_loop.run(move |event, _, flow| {
        // The engine's data lives as long as the window.
        let _ = &context;
        let closes = matches!(
            event,
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            }
        );
        #[cfg(target_os = "linux")]
        let closes = closes || matches!(event, Event::UserEvent(Signal::Close));
        let restarts = matches!(event, Event::UserEvent(Signal::Restart));
        if (closes || restarts) && ending.is_none() {
            placement.maximized = window.is_maximized();
            place::save(&folder, placement);
            // The window goes at once; the program ends when the engine has settled.
            window.set_visible(false);
            ending = Some(Instant::now() + SETTLE);
            restarting = restarts;
        }
        if matches!(event, Event::UserEvent(Signal::Show)) {
            ending = None;
        }
        if restarting && ending.is_some_and(|end| Instant::now() >= end) {
            // The new version must find the app free, so this one lets go of it first.
            first = None;
            content.restart();
            // Still here: the new version did not start. This one shows the app again.
            first = match claim(&[]) {
                Ok(Claim::First(first)) => Some(first),
                _ => None,
            };
            (ending, restarting) = (None, false);
            show(&window);
        }
        *flow = match ending {
            Some(end) if Instant::now() >= end => ControlFlow::Exit,
            Some(end) => ControlFlow::WaitUntil(end),
            None => ControlFlow::Wait,
        };
        match event {
            Event::WindowEvent {
                event: WindowEvent::Resized(size),
                ..
            } if !window.is_maximized() && size.width > 0 && size.height > 0 => {
                let size: LogicalSize<u32> = size.to_logical(window.scale_factor());
                (placement.width, placement.height) = (size.width, size.height);
            }
            Event::UserEvent(Signal::Show) => show(&window),
            Event::UserEvent(Signal::Attention) => {
                window.request_user_attention(Some(UserAttentionType::Informational));
            }
            Event::UserEvent(Signal::Changed) => {
                let _ = view.evaluate_script(STATE_CHANGED);
            }
            Event::UserEvent(Signal::Files) => {
                let _ = view.evaluate_script(FILES_WAIT);
            }
            Event::UserEvent(Signal::Called) => {
                let _ = view.evaluate_script(CALLS_WAIT);
            }
            Event::UserEvent(Signal::Opened(address)) => match content.opened(&address) {
                (Opened::SignIn { challenge }, Some(site)) => {
                    let done = proxy.clone();
                    let began = sign_in::begin(&site, &challenge, move |outcome| {
                        send(&done, Signal::SignIn(outcome));
                    });
                    waiting = began
                        .ok()
                        .filter(|began| browser::open(&began.page).is_ok());
                    if waiting.is_none() {
                        let _ = view.evaluate_script(&told(&Outcome::Failed));
                    }
                }
                (Opened::Browser(address), _) => {
                    let _ = browser::open(&address);
                }
                _ => {}
            },
            Event::UserEvent(Signal::SignIn(outcome)) => {
                drop(waiting.take());
                let _ = view.evaluate_script(&told(&outcome));
                show(&window);
            }
            // The window shows the app and nothing else. An address of the web that the top
            // page set out for goes to the person's browser instead.
            Event::UserEvent(Signal::Leaving(address)) => {
                if let Opened::Browser(address) = policy::outside(&address) {
                    let _ = browser::open(&address);
                }
            }
            // A page that took the app's place all the same is replaced by the app.
            Event::UserEvent(Signal::Left(address)) => {
                let _ = view.load_url(&facts.home);
                if let Opened::Browser(address) = policy::outside(&address) {
                    let _ = browser::open(&address);
                }
            }
            _ => {}
        }
        let _ = &first;
    })
}

/// Tells the person about a problem that kept the window from opening.
pub fn tell(title: &str, text: &str) {
    #[cfg(target_os = "linux")]
    {
        use gtk::prelude::*;
        if gtk::init().is_err() {
            return;
        }
        let dialog = gtk::MessageDialog::new(
            None::<&gtk::Window>,
            gtk::DialogFlags::MODAL,
            gtk::MessageType::Error,
            gtk::ButtonsType::Close,
            text,
        );
        dialog.set_title(title);
        dialog.run();
        dialog.close();
    }
    #[cfg(windows)]
    {
        rfd::MessageDialog::new()
            .set_level(rfd::MessageLevel::Error)
            .set_title(title)
            .set_description(text)
            .show();
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    let _ = (title, text);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn facts() -> Facts {
        Facts {
            id: "pdf-toolkit".to_owned(),
            name: "PDF <Toolkit>".to_owned(),
            version: "0.1.7".to_owned(),
            icon: None,
            folder: PathBuf::new(),
            size: (0, 0),
            home: String::new(),
        }
    }

    #[test]
    fn an_app_without_an_icon_opens_with_the_systems_own() {
        let mut facts = facts();
        assert!(icon(&facts).is_none());
        facts.icon = Some((vec![255; 4 * 8 * 8], 8));
        assert!(icon(&facts).is_some());
    }

    #[test]
    fn the_page_is_told_its_app_its_token_and_how_a_sign_in_ended() {
        let script = introduction(&facts(), "00ff");
        assert!(
            script.contains(
                r#"Object.freeze({"app":"pdf-toolkit","token":"00ff","version":"0.1.7"})"#
            ),
            "{script}"
        );
        assert_eq!(
            told(&Outcome::Code("w.a-b_c".to_owned())),
            r#"window.dispatchEvent(new CustomEvent('openware-window-sign-in',{detail:{"code":"w.a-b_c"}}));"#
        );
        for (outcome, word) in [
            (Outcome::Cancelled, "cancelled"),
            (Outcome::Timeout, "timeout"),
            (Outcome::Failed, "failed"),
        ] {
            assert!(told(&outcome).contains(&format!(r#"{{"error":"{word}"}}"#)));
        }
    }

    #[test]
    fn tokens_are_32_hex_characters_and_differ() {
        let (one, other) = (token().unwrap(), token().unwrap());
        assert_eq!(one.len(), 32);
        assert!(one.bytes().all(|byte| byte.is_ascii_hexdigit()));
        assert_ne!(one, other);
    }

    #[test]
    fn an_answer_keeps_its_status_headers_and_body() {
        let answer = response(Served::json(404, &json!({"a": 1})));
        assert_eq!(answer.status(), 404);
        assert_eq!(answer.headers()["content-type"], "application/json");
        assert_eq!(answer.body().as_ref(), b"{\"a\":1}");
    }
}
