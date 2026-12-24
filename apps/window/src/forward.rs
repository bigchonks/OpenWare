//! Passes the shell's account requests on to the website. The page in the window is the program's
//! own, so `/api` is not there: the program asks the site of the app's channel for it and gives
//! the page the answer. With no connection the page is told so, in the account service's words.

use std::sync::Mutex;
use std::time::Duration;

use ureq::Agent;
use wry::http::{HeaderMap, Method, Request};

use crate::serve::Served;
use crate::session::Jar;

const CONNECT: Duration = Duration::from_secs(10);
const WHOLE: Duration = Duration::from_secs(10 * 60);
const READ: Duration = Duration::from_secs(60);
/// The largest answer that is passed on: a cloud file's limit is far below it.
const MOST_ANSWER: u64 = 2 * 1024 * 1024 * 1024;
/// What the page's request carries on to the site, and what the site's answer carries back.
const PASSED_ON: [&str; 5] = [
    "accept",
    "accept-language",
    "content-type",
    "if-none-match",
    "x-file-name",
];
const PASSED_BACK: [&str; 8] = [
    "content-type",
    "cache-control",
    "content-disposition",
    "etag",
    "retry-after",
    "x-file-name",
    "x-file-type",
    "x-file-modified",
];

/// The answer for a request that cannot reach the account service.
pub fn unavailable() -> Served {
    Served::problem(503, "UNAVAILABLE", "Accounts need a connection")
}

/// The session the program holds for the site, and sends with what it passes on.
pub trait Session {
    /// The header that carries it, when somebody is signed in.
    fn header(&self) -> Option<(&'static str, String)>;
    /// Keeps what the site's answer changes of it.
    fn answered(&self, headers: &HeaderMap);
}

impl Session for Mutex<Jar> {
    fn header(&self) -> Option<(&'static str, String)> {
        let cookies = self.lock().ok()?.header()?;
        Some(("Cookie", cookies))
    }

    fn answered(&self, headers: &HeaderMap) {
        if let Ok(mut jar) = self.lock()
            && kept(&mut jar, headers)
        {
            let _ = jar.save();
        }
    }
}

fn is_local(site: &str) -> bool {
    let rest = site.strip_prefix("http://").unwrap_or_default();
    let host = rest.split(['/', ':']).next().unwrap_or_default();
    host == "localhost" || host.ends_with(".localhost") || host == "127.0.0.1"
}

fn agent(site: &str) -> Agent {
    let config = Agent::config_builder()
        .https_only(!is_local(site))
        .http_status_as_error(false)
        .max_redirects(0)
        .timeout_connect(Some(CONNECT))
        .timeout_global(Some(WHOLE))
        .timeout_per_read(Some(READ))
        .build();
    config.into()
}

/// The request the site gets: the page's, with the session and with the site as its origin, as a
/// request from the site's own page has.
fn outgoing(
    site: &str,
    session: Option<(&'static str, String)>,
    asked: &Request<Vec<u8>>,
) -> Option<Request<Vec<u8>>> {
    let path = asked.uri().path_and_query()?.as_str();
    let mut request = Request::builder()
        .method(asked.method().clone())
        .uri(format!("{site}{path}"))
        .header("Origin", site)
        .header("User-Agent", "openware-window");
    for name in PASSED_ON {
        if let Some(value) = asked.headers().get(name) {
            request = request.header(name, value.clone());
        }
    }
    if let Some((name, value)) = session {
        request = request.header(name, value);
    }
    request.body(asked.body().clone()).ok()
}

/// Keeps what the answer sets of the session. True when it changed.
fn kept(jar: &mut Jar, headers: &HeaderMap) -> bool {
    let set = headers.get_all("set-cookie").iter();
    let changes: Vec<bool> = set
        .filter_map(|value| value.to_str().ok())
        .map(|value| jar.take(value))
        .collect();
    changes.contains(&true)
}

/// Asks `site` what the page asked the program, and answers as the site did. The session the
/// site sets stays here: the page gets no cookie.
pub fn forward(site: &str, session: &dyn Session, asked: &Request<Vec<u8>>) -> Served {
    let Some(request) = outgoing(site, session.header(), asked) else {
        return Served::problem(400, "INVALID_REQUEST", "The request has no address");
    };
    let bodiless = asked.method() == Method::GET || asked.method() == Method::HEAD;
    let answer = if bodiless {
        let (parts, _) = request.into_parts();
        agent(site).run(Request::from_parts(parts, ()))
    } else {
        agent(site).run(request)
    };
    let Ok(mut answer) = answer else {
        return unavailable();
    };
    session.answered(answer.headers());
    let mut headers: Vec<(String, String)> = PASSED_BACK
        .iter()
        .filter_map(|name| {
            let value = answer.headers().get(*name)?.to_str().ok()?;
            Some(((*name).to_owned(), value.to_owned()))
        })
        .collect();
    let Ok(body) = answer
        .body_mut()
        .with_config()
        .limit(MOST_ANSWER)
        .read_to_vec()
    else {
        return unavailable();
    };
    headers.push(("content-length".to_owned(), body.len().to_string()));
    Served {
        status: answer.status().as_u16(),
        headers,
        body,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::thread;

    /// A site that answers one request with `answer` and gives back what it was sent.
    fn site(answer: &'static str) -> (String, thread::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());
        let served = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut sent = Vec::new();
            let mut buffer = [0u8; 4096];
            loop {
                let read = stream.read(&mut buffer).unwrap();
                sent.extend(&buffer[..read]);
                let text = String::from_utf8_lossy(&sent).into_owned();
                let Some(head) = text.find("\r\n\r\n") else {
                    continue;
                };
                let length = text
                    .lines()
                    .find_map(|line| {
                        line.to_ascii_lowercase()
                            .strip_prefix("content-length: ")?
                            .parse::<usize>()
                            .ok()
                    })
                    .unwrap_or(0);
                if sent.len() >= head + 4 + length {
                    break;
                }
            }
            stream.write_all(answer.as_bytes()).unwrap();
            String::from_utf8(sent).unwrap()
        });
        (address, served)
    }

    fn asked(method: &str, path: &str, body: &str) -> Request<Vec<u8>> {
        Request::builder()
            .method(method)
            .uri(format!("openware://localhost{path}"))
            .header("Content-Type", "application/json")
            .header("X-Openware-Window", "token")
            .header("Cookie", "the=page")
            .body(body.as_bytes().to_vec())
            .unwrap()
    }

    #[test]
    fn the_site_is_asked_with_the_session_and_its_answer_is_passed_back_without_cookies() {
        let (address, served) = site(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nSet-Cookie: openware_session=new; Path=/api; HttpOnly; Max-Age=60\r\nX-Other: 1\r\nContent-Length: 13\r\nConnection: close\r\n\r\n{\"user\":null}",
        );
        let mut jar = Jar::default();
        jar.take("flow=1; Max-Age=60");
        let jar = Mutex::new(jar);
        let answer = forward(
            &address,
            &jar,
            &asked("POST", "/api/auth/app/session?x=1", "{\"code\":\"w.1\"}"),
        );
        assert_eq!(answer.status, 200);
        assert_eq!(answer.body, b"{\"user\":null}");
        assert_eq!(
            answer.headers,
            [
                ("content-type".to_owned(), "application/json".to_owned()),
                ("content-length".to_owned(), "13".to_owned()),
            ]
        );
        let sent = served.join().unwrap().to_ascii_lowercase();
        assert!(
            sent.starts_with("post /api/auth/app/session?x=1 http/1.1\r\n"),
            "{sent}"
        );
        assert!(
            sent.contains(&format!("\r\norigin: {address}\r\n")),
            "{sent}"
        );
        assert!(sent.contains("\r\ncookie: flow=1\r\n"), "{sent}");
        assert!(
            sent.contains("\r\ncontent-type: application/json\r\n"),
            "{sent}"
        );
        assert!(
            !sent.contains("the=page") && !sent.contains("x-openware-window"),
            "{sent}"
        );
        assert!(sent.ends_with("{\"code\":\"w.1\"}"), "{sent}");
        assert_eq!(
            jar.lock().unwrap().header().as_deref(),
            Some("flow=1; openware_session=new")
        );
    }

    #[test]
    fn a_refusal_of_the_site_is_passed_back_as_it_is() {
        let (address, served) = site(
            "HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\nContent-Length: 34\r\nConnection: close\r\n\r\n{\"error\":{\"code\":\"SIGNED_OUT\"}}   ",
        );
        let jar = Mutex::new(Jar::default());
        let answer = forward(&address, &jar, &asked("GET", "/api/me", ""));
        assert_eq!(answer.status, 401);
        assert!(String::from_utf8_lossy(&answer.body).contains("SIGNED_OUT"));
        assert!(
            served
                .join()
                .unwrap()
                .starts_with("GET /api/me HTTP/1.1\r\n")
        );
    }

    #[test]
    fn a_site_that_cannot_be_reached_or_is_not_secure_is_unavailable() {
        let jar = Mutex::new(Jar::default());
        let closed = {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port())
        };
        for site in [closed.as_str(), "http://openware.example"] {
            let answer = forward(site, &jar, &asked("GET", "/api/me", ""));
            assert_eq!(answer.status, 503, "{site}");
            assert!(String::from_utf8_lossy(&answer.body).contains("UNAVAILABLE"));
        }
    }
}
