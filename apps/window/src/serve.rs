//! What the program answers its own window. The shell and the app come from the bundle, from two
//! origins that are apart as the website's are, with the headers the website sends. Requests for
//! the account service and for the program itself are named, and answered elsewhere.

use serde_json::json;
use wry::http::{Method, Request};

use crate::bundle::{Bundle, Found, Origin};

/// The names the web engine knows the two origins by.
pub const SHELL_SCHEME: &str = "openware";
pub const TOOL_SCHEME: &str = "openwaretool";

/// The origins as the page sees them. Windows shows a program's own addresses as HTTPS ones.
#[cfg(windows)]
pub const SHELL_ORIGIN: &str = "https://openware.localhost";
#[cfg(windows)]
pub const TOOL_ORIGIN: &str = "https://openwaretool.localhost";
#[cfg(not(windows))]
pub const SHELL_ORIGIN: &str = "openware://localhost";
#[cfg(not(windows))]
pub const TOOL_ORIGIN: &str = "openwaretool://localhost";

/// The header that marks a request as the shell's own. Only the top page is given the token.
pub const TOKEN_HEADER: &str = "X-Openware-Window";

const MANIFEST: &str = "/releases/current.json";
const API: &str = "/api/";
const PROGRAM: &str = "/window/";
const PAGE: &str = "index.html";
const KEPT: &str = "public, max-age=31536000, immutable";
const ASKED_AGAIN: &str = "no-cache";

/// An answer, before it is handed to the web engine.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Served {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl Served {
    pub fn json(status: u16, body: &serde_json::Value) -> Self {
        Self {
            status,
            headers: vec![
                ("Content-Type".to_owned(), "application/json".to_owned()),
                ("Cache-Control".to_owned(), "no-store".to_owned()),
            ],
            body: body.to_string().into_bytes(),
        }
    }

    /// A refusal in the account service's own form, which the shell reads.
    pub fn problem(status: u16, code: &str, message: &str) -> Self {
        Self::json(
            status,
            &json!({"error": {"code": code, "message": message}}),
        )
    }

    fn plain(status: u16, text: &str) -> Self {
        Self {
            status,
            headers: vec![("Content-Type".to_owned(), "text/plain".to_owned())],
            body: text.as_bytes().to_vec(),
        }
    }

    pub fn header(&self, name: &str) -> Option<&str> {
        let found = self
            .headers
            .iter()
            .find(|(n, _)| n.eq_ignore_ascii_case(name));
        found.map(|(_, value)| value.as_str())
    }
}

/// What a request to the shell's origin asks for.
#[derive(Debug, PartialEq, Eq)]
pub enum Route {
    Served(Served),
    /// The account service: passed on to the website.
    Api,
    /// The program itself, with the path after `/window/`.
    Program(String),
}

/// The shell's address of the app, which is all the window shows.
pub fn home(app: &str) -> String {
    format!("{SHELL_ORIGIN}/t/{app}")
}

/// Whether `address` is a page of the shell this program serves.
pub fn is_shell_page(address: &str) -> bool {
    address
        .strip_prefix(SHELL_ORIGIN)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with(['/', '?', '#']))
}

/// The release list the shell reads: this app alone, with its files on the app's origin.
pub fn manifest(bundle: &Bundle, environment: &str) -> Served {
    let app = bundle.app();
    let commit = "0".repeat(40);
    Served::json(
        200,
        &json!({
            "environment": environment,
            "tools_origin": TOOL_ORIGIN,
            "release": {
                "id": format!("desktop-{}", app.version),
                "environment": environment,
                "created_at": "1970-01-01T00:00:00.000Z",
                "commit": commit,
                "origin": "build",
                "from": null,
                "tools": [{
                    "id": app.id,
                    "name": app.name,
                    "description": app.description,
                    "project": app.project,
                    "capabilities": app.capabilities,
                    "telemetry_events": app.telemetry_events,
                    "build": app.build,
                    "commit": commit,
                    "version": app.version,
                }],
            },
        }),
    )
}

fn reads(method: &Method) -> bool {
    method == Method::GET || method == Method::HEAD
}

fn header<'a>(request: &'a Request<Vec<u8>>, name: &str) -> Option<&'a str> {
    request.headers().get(name)?.to_str().ok()
}

/// The part of a file of `size` bytes that a Range header asks for: its first and last byte.
/// One range is honoured; anything else gets the whole file, as HTTP allows.
fn range(asked: &str, size: u64) -> Option<Result<(u64, u64), ()>> {
    let (first, last) = asked.strip_prefix("bytes=")?.split_once('-')?;
    let number = |text: &str| text.parse::<u64>().ok();
    if first.is_empty() {
        let length = number(last)?.min(size);
        return Some(if length == 0 {
            Err(())
        } else {
            Ok((size - length, size - 1))
        });
    }
    let first = number(first)?;
    if first >= size {
        return Some(Err(()));
    }
    let last = if last.is_empty() {
        size - 1
    } else {
        number(last)?.min(size - 1)
    };
    (last >= first).then_some(Ok((first, last)))
}

fn file(
    bundle: &Bundle,
    origin: Origin,
    found: Found<'_>,
    cache: &str,
    request: &Request<Vec<u8>>,
) -> Served {
    let (kind, size) = (found.kind.to_owned(), found.size);
    let read = || bundle.read(found);
    contents(bundle.headers(origin), &kind, size, cache, request, read)
}

/// Answers with a file of `size` bytes, which `read` gives, or with the part of it the request
/// asks for.
fn contents(
    headers: &[(String, String)],
    kind: &str,
    size: u64,
    cache: &str,
    request: &Request<Vec<u8>>,
    read: impl FnOnce() -> std::io::Result<Vec<u8>>,
) -> Served {
    let mut headers = headers.to_vec();
    headers.push(("Content-Type".to_owned(), kind.to_owned()));
    headers.push(("Cache-Control".to_owned(), cache.to_owned()));
    headers.push(("Accept-Ranges".to_owned(), "bytes".to_owned()));
    if request.method() == Method::HEAD {
        return Served {
            status: 200,
            headers,
            body: Vec::new(),
        };
    }
    let Ok(body) = read() else {
        return Served::plain(500, "The file could not be read");
    };
    match header(request, "Range").and_then(|asked| range(asked, size)) {
        Some(Ok((first, last))) => {
            headers.push((
                "Content-Range".to_owned(),
                format!("bytes {first}-{last}/{size}"),
            ));
            let part = usize::try_from(first).ok().zip(usize::try_from(last).ok());
            let body = part.and_then(|(first, last)| body.get(first..=last).map(<[u8]>::to_vec));
            Served {
                status: 206,
                headers,
                body: body.unwrap_or_default(),
            }
        }
        Some(Err(())) => Served {
            status: 416,
            headers: vec![("Content-Range".to_owned(), format!("bytes */{size}"))],
            body: Vec::new(),
        },
        None => Served {
            status: 200,
            headers,
            body,
        },
    }
}

/// The answer for a file of an app that is not there.
pub fn missing(bundle: &Bundle) -> Served {
    let mut served = Served::plain(404, "Not found");
    served
        .headers
        .extend(bundle.headers(Origin::Tool).iter().cloned());
    served
}

/// The build a request to the app's origin names, and the path after it, when it reads a file.
fn build_of(request: &Request<Vec<u8>>) -> Option<(&str, &str)> {
    let path = request.uri().path().trim_start_matches('/');
    let named = path.split_once('/').unwrap_or((path, ""));
    reads(request.method()).then_some(named)
}

/// Answers a request to the shell's origin. `token` is what the top page was given: a request
/// for the account service or the program must carry it, so the app's frame can make neither.
/// `manifest` gives the release list.
pub fn shell(
    bundle: &Bundle,
    manifest: impl FnOnce() -> Served,
    token: &str,
    request: &Request<Vec<u8>>,
) -> Route {
    let path = request.uri().path();
    let guarded = path.starts_with(API) || path.starts_with(PROGRAM);
    if guarded {
        if header(request, TOKEN_HEADER) != Some(token) {
            return Route::Served(Served::problem(403, "FORBIDDEN", "Not the app's own page"));
        }
        return match path.strip_prefix(PROGRAM) {
            Some(rest) => Route::Program(rest.to_owned()),
            None => Route::Api,
        };
    }
    if !reads(request.method()) {
        return Route::Served(Served::plain(405, "Not allowed"));
    }
    if path == MANIFEST {
        return Route::Served(manifest());
    }
    let asked = path.trim_start_matches('/');
    let served = match bundle.find(Origin::Shell, asked) {
        Some(found) => {
            let cache = if asked.starts_with("assets/") {
                KEPT
            } else {
                ASKED_AGAIN
            };
            file(bundle, Origin::Shell, found, cache, request)
        }
        // The shell's page answers every address it has no file for, as on the website.
        None => match bundle.find(Origin::Shell, PAGE) {
            Some(page) => file(bundle, Origin::Shell, page, ASKED_AGAIN, request),
            None => Served::plain(404, "Not found"),
        },
    };
    Route::Served(served)
}

/// Answers a request to the app's origin: `/<build>/<path>`, as the tools Worker serves a build.
pub fn tool(bundle: &Bundle, request: &Request<Vec<u8>>) -> Served {
    let Some((_, rest)) = build_of(request).filter(|(build, _)| *build == bundle.app().build)
    else {
        return missing(bundle);
    };
    let rest = rest.trim_start_matches('/');
    let asked = if rest.is_empty() || rest.ends_with('/') {
        format!("{rest}{PAGE}")
    } else {
        rest.to_owned()
    };
    match bundle.find(Origin::Tool, &asked) {
        Some(found) => file(bundle, Origin::Tool, found, KEPT, request),
        None => missing(bundle),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bundle::testing::{BUILD, bundle};
    use serde_json::Value;

    const TOKEN: &str = "00112233445566778899aabbccddeeff";

    fn get(address: &str) -> Request<Vec<u8>> {
        Request::builder().uri(address).body(Vec::new()).unwrap()
    }

    fn with(method: &str, address: &str, headers: &[(&str, &str)]) -> Request<Vec<u8>> {
        let mut request = Request::builder().method(method).uri(address);
        for (name, value) in headers {
            request = request.header(*name, *value);
        }
        request.body(Vec::new()).unwrap()
    }

    fn served(route: Route) -> Served {
        match route {
            Route::Served(served) => served,
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn the_shell_s_origin_gives_its_files_and_its_page_for_every_other_address() {
        let bundle = bundle("shell");
        let page = served(shell(
            &bundle,
            || manifest(&bundle, "production"),
            TOKEN,
            &get("openware://localhost/t/pdf-toolkit"),
        ));
        assert_eq!(page.status, 200);
        assert_eq!(page.body, b"<div id=\"root\"></div>");
        assert_eq!(
            page.header("content-type"),
            Some("text/html; charset=utf-8")
        );
        assert_eq!(page.header("Cache-Control"), Some("no-cache"));
        assert_eq!(
            page.header("Content-Security-Policy"),
            Some("default-src 'self'")
        );
        let script = served(shell(
            &bundle,
            || manifest(&bundle, "production"),
            TOKEN,
            &get("openware://localhost/assets/app.js"),
        ));
        assert_eq!(script.body, b"shell();shell();shell();shell();");
        assert_eq!(script.header("Cache-Control"), Some(KEPT));
        let missing = served(shell(
            &bundle,
            || manifest(&bundle, "production"),
            TOKEN,
            &get("openware://localhost/assets/none.js"),
        ));
        assert_eq!(missing.body, page.body);
        let posted = with("POST", "openware://localhost/t/pdf-toolkit", &[]);
        assert_eq!(
            served(shell(
                &bundle,
                || manifest(&bundle, "production"),
                TOKEN,
                &posted
            ))
            .status,
            405
        );
    }

    #[test]
    fn the_release_list_holds_this_app_alone_on_the_app_s_origin() {
        let bundle = bundle("manifest");
        let list = served(shell(
            &bundle,
            || manifest(&bundle, "staging"),
            TOKEN,
            &get("openware://localhost/releases/current.json"),
        ));
        assert_eq!(list.header("Cache-Control"), Some("no-store"));
        let list: Value = serde_json::from_slice(&list.body).unwrap();
        assert_eq!(list["environment"], "staging");
        assert_eq!(list["tools_origin"], TOOL_ORIGIN);
        let tools = list["release"]["tools"].as_array().unwrap();
        assert_eq!(tools.len(), 1);
        assert_eq!(tools[0]["id"], "pdf-toolkit");
        assert_eq!(tools[0]["build"], BUILD);
        assert_eq!(tools[0]["version"], "0.1.7");
        assert_eq!(tools[0]["capabilities"], json!(["files.save", "ui.theme"]));
        assert!(tools[0].get("downloads").is_none());
    }

    #[test]
    fn the_account_service_and_the_program_answer_only_the_page_that_has_the_token() {
        let bundle = bundle("guard");
        for address in [
            "openware://localhost/api/me",
            "openware://localhost/window/state",
        ] {
            for headers in [
                vec![],
                vec![(TOKEN_HEADER, "ffffffffffffffffffffffffffffffff")],
            ] {
                let refused = served(shell(
                    &bundle,
                    || manifest(&bundle, "production"),
                    TOKEN,
                    &with("GET", address, &headers),
                ));
                assert_eq!(refused.status, 403, "{address}");
            }
        }
        let own = [(TOKEN_HEADER, TOKEN)];
        let api = with("POST", "openware://localhost/api/auth/app/session", &own);
        assert_eq!(
            shell(&bundle, || manifest(&bundle, "production"), TOKEN, &api),
            Route::Api
        );
        let program = with("POST", "openware://localhost/window/updates/check", &own);
        assert_eq!(
            shell(&bundle, || manifest(&bundle, "production"), TOKEN, &program),
            Route::Program("updates/check".to_owned())
        );
    }

    #[test]
    fn the_app_s_origin_gives_the_files_of_its_build_alone() {
        let bundle = bundle("tool");
        let page = tool(&bundle, &get(&format!("openwaretool://localhost/{BUILD}/")));
        assert_eq!(
            (page.status, page.body.as_slice()),
            (200, b"<main>app</main>".as_slice())
        );
        assert_eq!(page.header("Access-Control-Allow-Origin"), Some("*"));
        assert_eq!(page.header("Cache-Control"), Some(KEPT));
        let script = tool(
            &bundle,
            &get(&format!("openwaretool://localhost/{BUILD}/assets/tool.js")),
        );
        assert_eq!(script.body, b"tool();tool();tool();tool();tool();");
        for wrong in [
            "openwaretool://localhost/".to_owned(),
            format!("openwaretool://localhost/{BUILD}x/"),
            format!("openwaretool://localhost/{BUILD}/none.js"),
            format!("openwaretool://localhost/{}/", "f".repeat(32)),
            "openwaretool://localhost/assets/app.js".to_owned(),
        ] {
            let missing = tool(&bundle, &get(&wrong));
            assert_eq!(missing.status, 404, "{wrong}");
            assert_eq!(missing.header("Access-Control-Allow-Origin"), Some("*"));
        }
        let posted = with("POST", &format!("openwaretool://localhost/{BUILD}/"), &[]);
        assert_eq!(tool(&bundle, &posted).status, 404);
    }

    #[test]
    fn a_part_of_a_file_is_given_when_it_is_asked_for() {
        let bundle = bundle("range");
        let address = format!("openwaretool://localhost/{BUILD}/assets/tool.js");
        let part = tool(&bundle, &with("GET", &address, &[("Range", "bytes=0-5")]));
        assert_eq!(
            (part.status, part.body.as_slice()),
            (206, b"tool()".as_slice())
        );
        assert_eq!(part.header("Content-Range"), Some("bytes 0-5/35"));
        let end = tool(&bundle, &with("GET", &address, &[("Range", "bytes=-7")]));
        assert_eq!(end.body, b"tool();");
        let rest = tool(&bundle, &with("GET", &address, &[("Range", "bytes=28-")]));
        assert_eq!(rest.header("Content-Range"), Some("bytes 28-34/35"));
        let past = tool(&bundle, &with("GET", &address, &[("Range", "bytes=35-")]));
        assert_eq!(
            (past.status, past.header("Content-Range")),
            (416, Some("bytes */35"))
        );
        let whole = tool(&bundle, &with("GET", &address, &[("Range", "lines=1-2")]));
        assert_eq!((whole.status, whole.body.len()), (200, 35));
        let head = tool(&bundle, &with("HEAD", &address, &[]));
        assert_eq!((head.status, head.body.len()), (200, 0));
    }

    #[test]
    fn only_the_shell_s_own_pages_are_its_pages() {
        assert_eq!(home("notes"), format!("{SHELL_ORIGIN}/t/notes"));
        for inside in [
            SHELL_ORIGIN.to_owned(),
            home("notes"),
            format!("{SHELL_ORIGIN}?a=1"),
        ] {
            assert!(is_shell_page(&inside), "{inside}");
        }
        for outside in [
            format!("{SHELL_ORIGIN}.evil.test/"),
            format!("{SHELL_ORIGIN}:8443/"),
            format!("{TOOL_ORIGIN}/"),
            "https://openware.example/t/notes".to_owned(),
            "about:blank".to_owned(),
        ] {
            assert!(!is_shell_page(&outside), "{outside}");
        }
    }
}
