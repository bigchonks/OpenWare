//! The window: the app's own, with the system's web engine in it. The engine asks this program
//! for the shell and the app, which come from the bundle, and reaches the website only through
//! the program, for accounts.

use std::borrow::Cow;
use std::collections::HashMap;
#[cfg(target_os = "linux")]
use std::path::Path;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use openware_native::text::{t, t_with};
use serde_json::json;
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
use tao::window::{Icon, Window, WindowBuilder};
use wry::http::{Request, Response};
use wry::{
    NewWindowResponse, PageLoadEvent, RequestAsyncResponder, WebContext, WebView, WebViewBuilder,
};

use crate::bundle::{App, Bundle};
use crate::handoff::Handoff;
use crate::place::{self, Placement};
use crate::policy::{self, Opened, Site};
use crate::program::{self, Program};
use crate::serve::{self, Route, Served};
use crate::session::{self, Jar};
use crate::sign_in::{self, Outcome, Waiting};
use crate::{browser, forward, tile};
use openware_native::single::{self, Claim};

/// The website's dark background, shown until the page has drawn.
const BACKGROUND: (u8, u8, u8, u8) = (12, 13, 18, 255);
const ICON_SIDE: u32 = 64;
/// How long the program stays after its window closed. The web engine writes what a page stored
/// a moment after the page stored it, and a program that ends at once loses the last of it.
const SETTLE: Duration = Duration::from_millis(1500);
/// Debug builds let a test drive the window through the web engine's automation.
const AUTOMATION: &str = "OPENWARE_WINDOW_AUTOMATION";
/// The program looks for a newer version a moment after it opened, and then at this pace.
const FIRST_CHECK: Duration = Duration::from_secs(5);
const NEXT_CHECK: Duration = Duration::from_secs(6 * 60 * 60);
const STATE_CHANGED: &str = "window.dispatchEvent(new Event('openware-window-state'));";
const FILES_WAIT: &str = "window.dispatchEvent(new Event('openware-window-files'));";

enum Signal {
    /// Another start of the same app asks for this window.
    Show,
    /// Files were given to the app, and wait for the page.
    Files,
    /// The page closed its window.
    #[cfg(target_os = "linux")]
    Close,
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

/// A way to signal the window from any thread.
fn signaller(
    proxy: &EventLoopProxy<Signal>,
    signal: fn() -> Signal,
) -> impl Fn() + Send + Sync + 'static {
    let proxy = Mutex::new(proxy.clone());
    move || {
        if let Ok(proxy) = proxy.lock() {
            send(&proxy, signal());
        }
    }
}

fn token() -> Option<String> {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).ok()?;
    Some(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

/// What the page is told before any of its scripts run: that it is in a desktop window, for
/// which app, and the token that marks its own requests to the program.
fn introduction(app: &App, token: &str) -> String {
    let about = json!({"app": app.id, "version": app.version, "token": token});
    format!(
        "Object.defineProperty(window,'openwareWindow',{{value:Object.freeze({about}),writable:false,configurable:false}});"
    )
}

fn told(outcome: &Outcome) -> String {
    let detail = match outcome {
        Outcome::Code(code) => json!({"code": code}),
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

/// What answers the window's requests.
struct Local {
    bundle: Arc<Bundle>,
    program: Arc<Program>,
    handoff: Arc<Handoff>,
    folder: PathBuf,
    token: String,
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

    /// Answers the shell's origin. What takes time is answered from a thread of its own.
    fn shell(&self, request: Request<Vec<u8>>, responder: RequestAsyncResponder) {
        let environment = self.program.environment();
        match serve::shell(&self.bundle, environment, &self.token, &request) {
            Route::Served(served) => responder.respond(response(served)),
            Route::Api => {
                let (site, session) = (self.program.site(), self.session());
                std::thread::spawn(move || {
                    let served = match site {
                        Some(site) => forward::forward(&site, &session, &request),
                        None => forward::unavailable(),
                    };
                    responder.respond(response(served));
                });
            }
            Route::Program(path) => {
                let (program, files) = (Arc::clone(&self.program), Arc::clone(&self.handoff));
                std::thread::spawn(move || {
                    let served = files.answer(&path, &request).unwrap_or_else(|| {
                        match program::asked(&path, &request) {
                            Ok(asked) => program.answer(asked),
                            Err(refusal) => refusal,
                        }
                    });
                    responder.respond(response(served));
                });
            }
        }
    }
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

fn icon(app: &App) -> Option<Icon> {
    Icon::from_rgba(
        tile::rgba(&app.name, &app.project, ICON_SIDE),
        ICON_SIDE,
        ICON_SIDE,
    )
    .ok()
}

fn window_builder(app: &App, placement: Placement) -> WindowBuilder {
    let (least_width, least_height) = place::smallest();
    let builder = WindowBuilder::new()
        .with_title(&app.name)
        .with_inner_size(LogicalSize::new(placement.width, placement.height))
        .with_min_inner_size(LogicalSize::new(least_width, least_height))
        .with_maximized(placement.maximized)
        .with_window_icon(icon(app));
    #[cfg(windows)]
    let builder = {
        use tao::platform::windows::WindowBuilderExtWindows;
        builder.with_taskbar_icon(icon(app))
    };
    builder
}

fn web_view(
    local: Arc<Local>,
    window: &Window,
    context: &mut WebContext,
    proxy: &EventLoopProxy<Signal>,
) -> wry::Result<WebView> {
    let (opened, loading) = (proxy.clone(), proxy.clone());
    let app = local.bundle.app();
    let files = Arc::clone(&local.bundle);
    let shell = Arc::clone(&local);
    let builder = WebViewBuilder::new_with_web_context(context)
        .with_asynchronous_custom_protocol(
            serve::SHELL_SCHEME.to_owned(),
            move |_, request, responder| shell.shell(request, responder),
        )
        .with_custom_protocol(serve::TOOL_SCHEME.to_owned(), move |_, request| {
            response(serve::tool(&files, &request))
        })
        .with_url(serve::home(&app.id))
        .with_initialization_script_for_main_only(introduction(app, &local.token), true)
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

/// Looks for a newer version now and then, without a word when the site cannot be asked.
fn watch_updates(program: &Arc<Program>) {
    let program = Arc::clone(program);
    let _ = std::thread::Builder::new()
        .name("updates".to_owned())
        .spawn(move || {
            std::thread::sleep(FIRST_CHECK);
            loop {
                program.check(true);
                std::thread::sleep(NEXT_CHECK);
            }
        });
}

/// Where the page's request for a new window at `address` goes.
fn opened(program: &Program, app: &App, address: &str) -> (Opened, Option<Site>) {
    let site = program.site().and_then(|site| Site::new(&site, &app.id));
    match &site {
        Some(known) => (known.opened(address), site),
        None => (policy::outside(address), None),
    }
}

/// Opens the window of the app in `bundle`, with `files` for the app to open, and returns when
/// it is closed. A second start of the same app gives the first one its files, shows that
/// window and returns at once.
pub fn open(bundle: Bundle, files: Vec<PathBuf>) -> Result<(), String> {
    let bundle = Arc::new(bundle);
    let app = bundle.app().clone();
    let folder = crate::cli::folder(&app);

    #[cfg(target_os = "linux")]
    gtk::glib::set_prgname(Some(format!("openware-{}", app.id)));
    let event_loop = EventLoopBuilder::<Signal>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let handoff = Arc::new(Handoff::new(&app.id, &folder));
    let claim = {
        let (folder, proxy, handoff) = (folder.clone(), proxy.clone(), Arc::clone(&handoff));
        move |files: &[PathBuf]| {
            let (show, wait) = (
                signaller(&proxy, || Signal::Show),
                signaller(&proxy, || Signal::Files),
            );
            let handoff = Arc::clone(&handoff);
            single::claim(&folder, files, move |given| {
                if handoff.give(given) {
                    wait();
                }
                show();
            })
        }
    };
    let mut first = match claim(&files) {
        Ok(Claim::Second) => return Ok(()),
        Ok(Claim::First(first)) => Some(first),
        // A folder that cannot be written still shows the app, in a window of its own.
        Err(_) => None,
    };

    handoff.give(files);

    #[cfg(windows)]
    crate::loader::place().map_err(|error| engine_problem(&error))?;
    let program = Arc::new(Program::new(
        &app,
        &folder,
        signaller(&proxy, || Signal::Changed),
        signaller(&proxy, || Signal::Restart),
    ));
    let local = Arc::new(Local {
        bundle,
        program: Arc::clone(&program),
        handoff: Arc::clone(&handoff),
        folder: folder.clone(),
        token: token()
            .ok_or_else(|| t_with("problem.engine", &[("reason", &"no random numbers")]))?,
        sessions: Mutex::new(HashMap::new()),
    });
    let mut placement = place::load(&folder);
    let window = window_builder(&app, placement)
        .build(&event_loop)
        .map_err(|error| t_with("problem.engine", &[("reason", &error)]))?;
    let mut context = WebContext::new(Some(folder.join("profile")));
    if cfg!(debug_assertions) && std::env::var_os(AUTOMATION).is_some() {
        context.set_allows_automation(true);
    }
    let view =
        web_view(local, &window, &mut context, &proxy).map_err(|error| engine_problem(&error))?;
    watch_updates(&program);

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
            program.restart();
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
            Event::UserEvent(Signal::Changed) => {
                let _ = view.evaluate_script(STATE_CHANGED);
            }
            Event::UserEvent(Signal::Files) => {
                let _ = view.evaluate_script(FILES_WAIT);
            }
            Event::UserEvent(Signal::Opened(address)) => match opened(&program, &app, &address) {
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
                let _ = view.load_url(&serve::home(&app.id));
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

    fn app() -> App {
        App {
            id: "pdf-toolkit".to_owned(),
            name: "PDF <Toolkit>".to_owned(),
            description: String::new(),
            project: "pdf".to_owned(),
            version: "0.1.7".to_owned(),
            build: "0".repeat(32),
            capabilities: Vec::new(),
            telemetry_events: Vec::new(),
        }
    }

    #[test]
    fn the_page_is_told_its_app_its_token_and_how_a_sign_in_ended() {
        let script = introduction(&app(), "00ff");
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
