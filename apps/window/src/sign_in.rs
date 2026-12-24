//! Signing the window in. The person signs in with their own browser, which the website then
//! sends back to this computer with a code that works once. The program only carries the code to
//! the page in the window: the page made the secret that the code needs, and trades both for its
//! session. A request that does not carry this sign-in's state is refused, so no other page or
//! program on the computer can end it.

use std::io::{self, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use crate::policy::Site;

/// How long the browser has to come back.
pub const WAIT: Duration = Duration::from_secs(5 * 60);
const POLL: Duration = Duration::from_millis(100);
/// How long a connection from the browser has to send its request.
const BROWSER: Duration = Duration::from_secs(3);
const MOST_REQUEST: usize = 8 * 1024;
const MOST_CODE: usize = 512;
const MOST_DEVICE: usize = 64;

/// How a sign-in ended, as the page in the window is told.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Outcome {
    /// The code that the page trades for its session.
    Code(String),
    /// The program made and keeps the session itself, as the Openware app does.
    Done,
    Cancelled,
    Timeout,
    Failed,
}

/// A sign-in that waits for the browser. Dropping it ends the wait without an outcome.
#[derive(Debug)]
pub struct Waiting {
    /// The page the browser opens.
    pub page: String,
    ended: Arc<AtomicBool>,
}

impl Drop for Waiting {
    fn drop(&mut self) {
        self.ended.store(true, Ordering::Relaxed);
    }
}

/// The name of this computer, which the website shows when it asks whether to sign the window in.
pub fn computer() -> String {
    let named = if cfg!(windows) {
        std::env::var("COMPUTERNAME").ok()
    } else {
        ["/proc/sys/kernel/hostname", "/etc/hostname"]
            .iter()
            .find_map(|file| std::fs::read_to_string(file).ok())
            .or_else(|| std::env::var("HOSTNAME").ok())
    };
    let name = named.unwrap_or_default();
    let name: String = name
        .trim()
        .chars()
        .filter(|c| !c.is_control())
        .take(MOST_DEVICE)
        .collect();
    if name.is_empty() {
        "Computer".to_owned()
    } else {
        name
    }
}

fn random_hex(bytes: usize) -> io::Result<String> {
    let mut raw = vec![0u8; bytes];
    getrandom::fill(&mut raw).map_err(|_| io::Error::other("no random numbers"))?;
    Ok(raw.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn is_code(text: &str) -> bool {
    let plain = |c: char| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-');
    !text.is_empty() && text.len() <= MOST_CODE && text.chars().all(plain)
}

/// What the browser brought, from the first line of its request. None for a request that is not
/// this sign-in's.
fn brought(request: &str, state: &str) -> Option<Outcome> {
    let mut words = request.lines().next()?.split(' ');
    let (method, target) = (words.next()?, words.next()?);
    let query = target.strip_prefix("/?")?;
    if method != "GET" {
        return None;
    }
    let field = |name: &str| {
        let found = url::form_urlencoded::parse(query.as_bytes()).find(|(key, _)| key == name);
        found.map(|(_, value)| value.into_owned())
    };
    if field("state").as_deref() != Some(state) {
        return None;
    }
    Some(match (field("code"), field("error")) {
        (Some(code), None) if is_code(&code) => Outcome::Code(code),
        (None, Some(error)) if error == "cancelled" => Outcome::Cancelled,
        _ => Outcome::Failed,
    })
}

fn request_of(stream: &mut TcpStream) -> Option<String> {
    stream.set_read_timeout(Some(BROWSER)).ok()?;
    stream.set_write_timeout(Some(BROWSER)).ok()?;
    let mut read = Vec::new();
    let mut buffer = [0u8; 1024];
    while !read.windows(2).any(|pair| pair == b"\r\n") && read.len() < MOST_REQUEST {
        match stream.read(&mut buffer) {
            Ok(0) | Err(_) => break,
            Ok(count) => read.extend_from_slice(&buffer[..count]),
        }
    }
    Some(String::from_utf8_lossy(&read).into_owned())
}

fn answer(stream: &mut TcpStream, head: &str) {
    let text = format!(
        "HTTP/1.1 {head}\r\nCache-Control: no-store\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
    );
    let _ = stream.write_all(text.as_bytes());
    let _ = stream.shutdown(Shutdown::Both);
}

fn wait(
    listener: &TcpListener,
    site: &Site,
    state: &str,
    ended: &AtomicBool,
    wait: Duration,
) -> Option<Outcome> {
    let started = Instant::now();
    loop {
        if ended.load(Ordering::Relaxed) {
            return None;
        }
        if started.elapsed() >= wait {
            return Some(Outcome::Timeout);
        }
        let Ok((mut stream, _)) = listener.accept() else {
            std::thread::sleep(POLL);
            continue;
        };
        let _ = stream.set_nonblocking(false);
        let found = request_of(&mut stream).and_then(|request| brought(&request, state));
        let Some(outcome) = found else {
            answer(&mut stream, "400 Bad Request");
            continue;
        };
        let page = match outcome {
            Outcome::Code(_) => "return",
            Outcome::Cancelled => "cancelled",
            _ => "failed",
        };
        answer(
            &mut stream,
            &format!("302 Found\r\nLocation: {}", site.ending(page)),
        );
        return Some(outcome);
    }
}

/// Starts a sign-in for the challenge the page made: listens on this computer only, on a port
/// the system picks, and calls `done` once with how it ended, unless it is dropped first.
pub fn begin(
    site: &Site,
    challenge: &str,
    done: impl FnOnce(Outcome) + Send + 'static,
) -> io::Result<Waiting> {
    begin_within(site, challenge, WAIT, done)
}

pub(crate) fn begin_within(
    site: &Site,
    challenge: &str,
    limit: Duration,
    done: impl FnOnce(Outcome) + Send + 'static,
) -> io::Result<Waiting> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    listener.set_nonblocking(true)?;
    let port = listener.local_addr()?.port();
    let state = random_hex(16)?;
    let page = site.sign_in_page(challenge, port, &state, &computer());
    let ended = Arc::new(AtomicBool::new(false));
    let (site, watched) = (site.clone(), ended.clone());
    std::thread::Builder::new()
        .name("sign-in".to_owned())
        .spawn(move || {
            let outcome = wait(&listener, &site, &state, &watched, limit);
            drop(listener);
            if let Some(outcome) = outcome.filter(|_| !watched.load(Ordering::Relaxed)) {
                done(outcome);
            }
        })?;
    Ok(Waiting { page, ended })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::{Receiver, channel};

    const CHALLENGE: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

    fn site() -> Site {
        Site::new("https://openware.example", "pdf-toolkit").unwrap()
    }

    fn started(limit: Duration) -> (Waiting, Receiver<Outcome>) {
        let (send, outcomes) = channel();
        let waiting = begin_within(&site(), CHALLENGE, limit, move |outcome| {
            let _ = send.send(outcome);
        })
        .unwrap();
        (waiting, outcomes)
    }

    fn field(page: &str, name: &str) -> String {
        let url = url::Url::parse(page).unwrap();
        let found = url.query_pairs().find(|(key, _)| key == name);
        found.map(|(_, value)| value.into_owned()).unwrap()
    }

    /// The browser comes back: asks the program for `target` and gives the answer's head.
    fn browser(page: &str, target: &str) -> String {
        let port: u16 = field(page, "port").parse().unwrap();
        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream
            .write_all(
                format!("GET {target} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n\r\n").as_bytes(),
            )
            .unwrap();
        let mut answer = String::new();
        stream.read_to_string(&mut answer).unwrap();
        answer
    }

    #[test]
    fn the_page_for_the_browser_names_this_sign_in() {
        let (waiting, _outcomes) = started(WAIT);
        assert!(
            waiting
                .page
                .starts_with("https://openware.example/account/app?")
        );
        assert_eq!(field(&waiting.page, "challenge"), CHALLENGE);
        assert_eq!(field(&waiting.page, "app"), "pdf-toolkit");
        assert_eq!(field(&waiting.page, "state").len(), 32);
        assert!(!field(&waiting.page, "device").is_empty());
        let (other, _outcomes) = started(WAIT);
        assert_ne!(field(&waiting.page, "state"), field(&other.page, "state"));
    }

    #[test]
    fn the_browser_brings_a_code_and_is_sent_on() {
        let (waiting, outcomes) = started(WAIT);
        let state = field(&waiting.page, "state");
        let answer = browser(&waiting.page, &format!("/?code=w.Ab-c_9&state={state}"));
        assert!(answer.starts_with("HTTP/1.1 302 Found\r\n"), "{answer}");
        assert!(
            answer.contains(
                "Location: https://openware.example/account/app/return?app=pdf-toolkit\r\n"
            ),
            "{answer}"
        );
        assert_eq!(
            outcomes.recv_timeout(BROWSER).unwrap(),
            Outcome::Code("w.Ab-c_9".to_owned())
        );
    }

    #[test]
    fn a_request_without_the_state_changes_nothing() {
        let (waiting, outcomes) = started(WAIT);
        let state = field(&waiting.page, "state");
        for target in [
            "/?code=abc&state=wrong".to_owned(),
            "/?code=abc".to_owned(),
            "/favicon.ico".to_owned(),
            format!("/other?code=abc&state={state}"),
        ] {
            let answer = browser(&waiting.page, &target);
            assert!(answer.starts_with("HTTP/1.1 400 "), "{target}: {answer}");
        }
        assert!(outcomes.try_recv().is_err());
        let answer = browser(&waiting.page, &format!("/?error=cancelled&state={state}"));
        assert!(
            answer.contains(
                "Location: https://openware.example/account/app/cancelled?app=pdf-toolkit\r\n"
            ),
            "{answer}"
        );
        assert_eq!(outcomes.recv_timeout(BROWSER).unwrap(), Outcome::Cancelled);
    }

    #[test]
    fn a_code_that_is_no_code_fails_the_sign_in() {
        for brought in [
            "code=a%20b",
            "code=",
            "error=other",
            "code=abc&error=cancelled",
            "x=1",
        ] {
            let (waiting, outcomes) = started(WAIT);
            let state = field(&waiting.page, "state");
            let answer = browser(&waiting.page, &format!("/?{brought}&state={state}"));
            assert!(
                answer.contains(
                    "Location: https://openware.example/account/app/failed?app=pdf-toolkit\r\n"
                ),
                "{brought}: {answer}"
            );
            assert_eq!(
                outcomes.recv_timeout(BROWSER).unwrap(),
                Outcome::Failed,
                "{brought}"
            );
        }
    }

    #[test]
    fn the_wait_ends_by_itself_and_a_dropped_sign_in_says_nothing() {
        let (_waiting, outcomes) = started(Duration::from_millis(150));
        assert_eq!(outcomes.recv_timeout(BROWSER).unwrap(), Outcome::Timeout);

        let (waiting, outcomes) = started(WAIT);
        let port: u16 = field(&waiting.page, "port").parse().unwrap();
        drop(waiting);
        assert!(outcomes.recv_timeout(Duration::from_secs(2)).is_err());
        assert!(TcpStream::connect(("127.0.0.1", port)).is_err());
    }
}
