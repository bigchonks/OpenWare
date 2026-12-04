//! The person's Openware account in the Openware app. Signing in happens in the browser: the app opens
//! the website, waits on this computer for the browser to come back with a code that works once,
//! and trades the code for a session of its own. The session is kept in a file only the person
//! reads. No installed app is ever given it.

use std::fmt;
use std::io::{self, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use openware_native::text::{t, t_with};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use ureq::Agent;

const FILE: &str = "account.json";
/// How long the browser has to come back.
const WAIT: Duration = Duration::from_secs(5 * 60);
const POLL: Duration = Duration::from_millis(100);
/// How long a connection from the browser has to send its request.
const BROWSER: Duration = Duration::from_secs(3);
const CONNECT: Duration = Duration::from_secs(10);
const REQUEST: Duration = Duration::from_secs(20);
const MOST_REQUEST: usize = 8 * 1024;
const MOST_ANSWER: u64 = 64 * 1024;
const MOST_CODE: usize = 512;
const MOST_DEVICE: usize = 64;

/// Who an account belongs to, as the accounts service names them.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct User {
    pub id: String,
    pub name: String,
    pub plan: String,
}

impl User {
    fn read(value: &Value) -> Option<Self> {
        let text = |name: &str| value.get(name).and_then(Value::as_str).map(str::to_owned);
        Some(Self {
            id: text("id")?,
            name: text("displayName").filter(|name| !name.trim().is_empty())?,
            plan: text("plan")?,
        })
    }

    fn json(&self) -> Value {
        json!({"id": self.id, "displayName": self.name, "plan": self.plan})
    }

    /// Up to two initials, as the website's avatar shows: "Grace Hopper" gives "GH".
    pub fn initials(&self) -> String {
        let words = self.name.split_whitespace().take(2);
        words
            .filter_map(|word| word.chars().next())
            .flat_map(char::to_uppercase)
            .collect()
    }

    /// The plan as the person reads it. A plan this version does not know is shown as it is named.
    pub fn plan_name(&self) -> String {
        match self.plan.as_str() {
            "free" => t("account.plan.free"),
            "openware" => t("account.plan.openware"),
            other => other.to_owned(),
        }
    }
}

/// Who is signed in.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Account {
    pub user: User,
    /// The account's address, where it has one and the service has said so.
    pub email: Option<String>,
}

/// A session of the Openware app, as it is kept between runs.
#[derive(Clone, PartialEq, Eq)]
pub struct Kept {
    /// The site the session belongs to. Its token is sent nowhere else.
    site: String,
    token: String,
    pub account: Account,
}

impl fmt::Debug for Kept {
    /// Without the token, so it never reaches a log.
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Kept")
            .field("site", &self.site)
            .field("account", &self.account)
            .finish_non_exhaustive()
    }
}

impl Kept {
    pub fn site(&self) -> &str {
        &self.site
    }

    /// Whether this is the session `other` is, whoever the service now says it belongs to.
    pub fn same_session(&self, other: &Self) -> bool {
        self.site == other.site && self.token == other.token
    }

    fn read(kept: &Value) -> Option<Self> {
        let text = |name: &str| kept.get(name).and_then(Value::as_str).map(str::to_owned);
        Some(Self {
            site: text("site").filter(|site| !site.is_empty())?,
            token: text("token").filter(|token| !token.is_empty())?,
            account: Account {
                user: User::read(kept.get("user")?)?,
                email: text("email"),
            },
        })
    }

    fn json(&self) -> Value {
        json!({
            "site": self.site,
            "token": self.token,
            "user": self.account.user.json(),
            "email": self.account.email,
        })
    }
}

fn file(state: &Path) -> PathBuf {
    state.join(FILE)
}

/// The session kept in `state`, if there is one that can be read.
pub fn load(state: &Path) -> Option<Kept> {
    let text = std::fs::read_to_string(file(state)).ok()?;
    Kept::read(&serde_json::from_str(&text).ok()?)
}

#[cfg(unix)]
fn owner_only(options: &mut std::fs::OpenOptions) {
    use std::os::unix::fs::OpenOptionsExt;
    options.mode(0o600);
}

/// On Windows the person's own folder, which no other user reads, is the protection.
#[cfg(not(unix))]
fn owner_only(_: &mut std::fs::OpenOptions) {}

/// Keeps the session in `state`, in a file that only the person reads from the moment it exists.
pub fn keep(state: &Path, kept: &Kept) -> io::Result<()> {
    std::fs::create_dir_all(state)?;
    let file = file(state);
    let scratch = file.with_file_name(format!("{FILE}.{}", std::process::id()));
    // A scratch file left by an earlier run may be readable by others: this one is made anew.
    let _ = std::fs::remove_file(&scratch);
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create_new(true);
    owner_only(&mut options);
    let written = options
        .open(&scratch)
        .and_then(|mut scratch| scratch.write_all(kept.json().to_string().as_bytes()))
        .and_then(|()| std::fs::rename(&scratch, &file));
    written.inspect_err(|_| {
        let _ = std::fs::remove_file(&scratch);
    })
}

/// Forgets the session kept in `state`.
pub fn forget(state: &Path) {
    let _ = std::fs::remove_file(file(state));
}

/// Why nobody was signed in.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Problem {
    /// The person pressed Cancel in the app.
    Cancelled,
    /// The person chose in the browser not to sign the app in.
    Declined,
    Failed(String),
}

impl fmt::Display for Problem {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Cancelled => f.write_str(&t("account.problem.cancelled")),
            Self::Declined => f.write_str(&t("account.problem.declined")),
            Self::Failed(reason) => f.write_str(reason),
        }
    }
}

fn failed(key: &str, detail: &dyn fmt::Display) -> Problem {
    Problem::Failed(t_with(key, &[("detail", detail)]))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// `bytes` random bytes as lowercase hex.
fn secret(bytes: usize) -> Result<String, Problem> {
    let mut random = vec![0u8; bytes];
    getrandom::fill(&mut random).map_err(|error| failed("account.problem.start", &error))?;
    Ok(hex(&random))
}

/// The challenge the browser carries for a verifier: only the program that made the verifier
/// can trade the code the website gives for it.
pub fn challenge(verifier: &str) -> String {
    hex(&Sha256::digest(verifier.as_bytes()))
}

/// Text as a part of a query: everything but letters, digits and `-._~` as `%XX`.
pub fn encoded(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || b"-._~".contains(&byte) {
            out.push(char::from(byte));
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

/// A part of a query as the text it stands for. A `%` that starts no byte stays as it is.
fn decoded(part: &str) -> String {
    let bytes = part.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while let Some(&byte) = bytes.get(at) {
        let pair = bytes.get(at + 1..at + 3).and_then(|pair| {
            let pair = std::str::from_utf8(pair).ok()?;
            u8::from_str_radix(pair, 16).ok()
        });
        match (byte, pair) {
            (b'%', Some(value)) => {
                out.push(value);
                at += 3;
            }
            (b'+', _) => {
                out.push(b' ');
                at += 1;
            }
            _ => {
                out.push(byte);
                at += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// What the browser came back with.
#[derive(Debug, PartialEq, Eq)]
enum Came {
    Code(String),
    Declined,
    /// Another request, or one that does not carry this sign-in's state.
    Other,
}

/// Reads the first line of a request: only `GET /?...` with this sign-in's `state` counts.
fn came(request: &str, state: &str) -> Came {
    let mut words = request.lines().next().unwrap_or_default().split(' ');
    let (method, target) = (words.next(), words.next().unwrap_or_default());
    let Some(query) = target.strip_prefix("/?") else {
        return Came::Other;
    };
    let value = |name: &str| {
        let pairs = query.split('&').filter_map(|pair| pair.split_once('='));
        let mut values = pairs.filter(|(key, _)| *key == name);
        values.next().map(|(_, value)| decoded(value))
    };
    if method != Some("GET") || value("state").as_deref() != Some(state) {
        return Came::Other;
    }
    if value("error").as_deref() == Some("cancelled") {
        return Came::Declined;
    }
    match value("code") {
        Some(code) if !code.is_empty() && code.len() <= MOST_CODE => Came::Code(code),
        _ => Came::Other,
    }
}

/// The request a connection sends, up to the end of its headers.
fn request(stream: &mut TcpStream) -> String {
    let mut request = Vec::new();
    let mut part = [0u8; 512];
    while !request.windows(4).any(|window| window == b"\r\n\r\n") && request.len() < MOST_REQUEST {
        match stream.read(&mut part) {
            Ok(read) if read > 0 => request.extend_from_slice(part.get(..read).unwrap_or_default()),
            _ => break,
        }
    }
    String::from_utf8_lossy(&request).into_owned()
}

fn answer(stream: &mut TcpStream, head: &str) {
    let answer = format!(
        "HTTP/1.1 {head}\r\nContent-Length: 0\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"
    );
    let _ = stream.write_all(answer.as_bytes());
    let _ = stream.flush();
    let _ = stream.shutdown(Shutdown::Write);
}

/// The name of this computer, which the website shows when it asks whether to sign the app in.
fn computer() -> String {
    let named = if cfg!(windows) {
        std::env::var("COMPUTERNAME").ok()
    } else {
        ["/proc/sys/kernel/hostname", "/etc/hostname"]
            .iter()
            .find_map(|file| std::fs::read_to_string(file).ok())
            .or_else(|| std::env::var("HOSTNAME").ok())
    };
    let name: String = named
        .unwrap_or_default()
        .trim()
        .chars()
        .filter(|c| !c.is_control())
        .take(MOST_DEVICE)
        .collect();
    if name.is_empty() {
        t("account.computer")
    } else {
        name
    }
}

/// The agent for requests to `site`, which is HTTPS or this computer. A redirect is never
/// followed: the accounts service sends none, and a session's token goes to no other address.
fn agent(site: &str) -> Agent {
    let config = Agent::config_builder()
        .https_only(site.starts_with("https://"))
        .timeout_connect(Some(CONNECT))
        .timeout_global(Some(REQUEST))
        .max_redirects(0)
        .http_status_as_error(false)
        .user_agent(format!("openware-desktop/{}", openware_native::version()))
        .build();
    config.into()
}

fn unreachable(error: &ureq::Error) -> String {
    match error {
        ureq::Error::Timeout(_) => "it took too long to answer".to_owned(),
        ureq::Error::HostNotFound => "its address was not found".to_owned(),
        other => other.to_string(),
    }
}

/// What the service answered: the status and the body, read as JSON where it is JSON.
fn answered(
    response: Result<ureq::http::Response<ureq::Body>, ureq::Error>,
) -> Result<(u16, Value), String> {
    let mut response = response.map_err(|error| unreachable(&error))?;
    let status = response.status().as_u16();
    let body = response.body_mut().with_config().limit(MOST_ANSWER);
    let text = body.read_to_string().unwrap_or_default();
    Ok((status, serde_json::from_str(&text).unwrap_or_default()))
}

/// Why the service refused: its own words, else its status.
fn refusal(status: u16, body: &Value) -> String {
    let message = body.pointer("/error/message").and_then(Value::as_str);
    message.map_or_else(
        || format!("it answered with status {status}"),
        str::to_owned,
    )
}

/// Trades the code the browser brought for a session.
fn exchange(site: &str, code: &str, verifier: &str) -> Result<Kept, Problem> {
    let body = json!({"code": code, "verifier": verifier}).to_string();
    let sent = agent(site)
        .post(format!("{site}/api/auth/app/token"))
        .header("Content-Type", "application/json")
        .header("Accept", "application/json")
        .send(body);
    let (status, body) = answered(sent).map_err(|why| failed("account.problem.network", &why))?;
    if status != 200 {
        return Err(failed("account.problem.exchange", &refusal(status, &body)));
    }
    let token = body
        .get("token")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let user = body.get("user").and_then(User::read);
    match (token, user) {
        ("", _) | (_, None) => Err(failed(
            "account.problem.exchange",
            &"its answer could not be read",
        )),
        (token, Some(user)) => Ok(Kept {
            site: site.to_owned(),
            token: token.to_owned(),
            account: Account { user, email: None },
        }),
    }
}

/// A sign-in that waits for the browser.
pub struct Attempt {
    listener: TcpListener,
    site: String,
    verifier: String,
    state: String,
    path: String,
}

impl Attempt {
    /// Starts to listen on this computer and makes the secrets of one sign-in at `site`.
    pub fn begin(site: &str) -> Result<Self, Problem> {
        let start = |error: io::Error| failed("account.problem.start", &error);
        let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(start)?;
        listener.set_nonblocking(true).map_err(start)?;
        let port = listener.local_addr().map_err(start)?.port();
        let (verifier, state) = (secret(32)?, secret(16)?);
        let path = format!(
            "/account/app?challenge={}&port={port}&state={state}&device={}",
            challenge(&verifier),
            encoded(&computer())
        );
        Ok(Self {
            listener,
            site: site.to_owned(),
            verifier,
            state,
            path,
        })
    }

    /// The page of the site that signs the app in, with its query: what the browser opens.
    pub fn path(&self) -> &str {
        &self.path
    }

    /// The whole address of that page.
    pub fn address(&self) -> String {
        format!("{}{}", self.site, self.path)
    }

    /// Waits for the browser to come back, trades its code for a session and keeps the session
    /// in `state`. Gives up after five minutes, or as soon as `cancelled` is set.
    pub fn finish(self, state: &Path, cancelled: &AtomicBool) -> Result<Kept, Problem> {
        let deadline = Instant::now() + WAIT;
        loop {
            if cancelled.load(Ordering::Relaxed) {
                return Err(Problem::Cancelled);
            }
            if Instant::now() >= deadline {
                return Err(Problem::Failed(t("account.problem.timeout")));
            }
            match self.listener.accept() {
                Ok((mut stream, _)) => {
                    if let Some(outcome) = self.receive(&mut stream, state) {
                        return outcome;
                    }
                }
                Err(error) if error.kind() == io::ErrorKind::WouldBlock => std::thread::sleep(POLL),
                Err(error) => return Err(failed("account.problem.start", &error)),
            }
        }
    }

    /// Answers one connection. `None` when it was not the browser coming back from this sign-in.
    fn receive(&self, stream: &mut TcpStream, state: &Path) -> Option<Result<Kept, Problem>> {
        // On some systems a connection starts as its listener is: not waiting.
        let _ = stream.set_nonblocking(false);
        let _ = stream.set_read_timeout(Some(BROWSER));
        let _ = stream.set_write_timeout(Some(BROWSER));
        let page = |name: &str| format!("302 Found\r\nLocation: {}/account/app/{name}", self.site);
        match came(&request(stream), &self.state) {
            Came::Other => {
                answer(stream, "400 Bad Request");
                None
            }
            Came::Declined => {
                answer(stream, &page("cancelled"));
                Some(Err(Problem::Declined))
            }
            Came::Code(code) => {
                let outcome = exchange(&self.site, &code, &self.verifier).and_then(|kept| {
                    match keep(state, &kept) {
                        Ok(()) => Ok(kept),
                        Err(error) => {
                            // A session nobody can use again is ended where it lives.
                            end(&kept);
                            Err(failed("account.problem.keep", &error))
                        }
                    }
                });
                answer(
                    stream,
                    &page(if outcome.is_ok() { "done" } else { "failed" }),
                );
                Some(outcome)
            }
        }
    }
}

/// What the service says of a kept session.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Checked {
    /// The session holds, for this account.
    Holds(Account),
    /// The service no longer knows the session.
    Ended,
    /// The service could not be asked, so the session is kept: the app works offline.
    Unknown,
}

/// Asks the service whether the session still holds, and who it belongs to.
pub fn check(kept: &Kept) -> Checked {
    let sent = agent(&kept.site)
        .get(format!("{}/api/app/account", kept.site))
        .header("Authorization", format!("Bearer {}", kept.token))
        .header("Accept", "application/json")
        .call();
    match answered(sent) {
        Ok((200, body)) => {
            let email = body.get("email").and_then(Value::as_str).map(str::to_owned);
            let user = body.get("user").and_then(User::read);
            user.map_or(Checked::Unknown, |user| {
                Checked::Holds(Account { user, email })
            })
        }
        Ok((401, _)) => Checked::Ended,
        _ => Checked::Unknown,
    }
}

/// Ends the session at the service. True when the service was told, or knew it no longer.
pub fn end(kept: &Kept) -> bool {
    let sent = agent(&kept.site)
        .post(format!("{}/api/app/sign-out", kept.site))
        .header("Authorization", format!("Bearer {}", kept.token))
        .send_empty();
    matches!(answered(sent), Ok((200..=299 | 401, _)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user(name: &str, plan: &str) -> User {
        User {
            id: "u1".to_owned(),
            name: name.to_owned(),
            plan: plan.to_owned(),
        }
    }

    #[test]
    fn initials_are_the_website_s() {
        for (name, expected) in [
            ("Grace Hopper", "GH"),
            ("grace", "G"),
            ("  ada   lovelace  king ", "AL"),
            ("Émile zola", "ÉZ"),
            ("", ""),
        ] {
            assert_eq!(user(name, "free").initials(), expected, "{name}");
        }
    }

    #[test]
    fn a_query_part_is_encoded_and_read_back() {
        assert_eq!(encoded("Chonks's PC #1"), "Chonks%27s%20PC%20%231");
        assert_eq!(encoded("büro-pc_2.local~"), "b%C3%BCro-pc_2.local~");
        for text in ["Chonks's PC #1", "büro & co = 100%", "a+b", ""] {
            assert_eq!(decoded(&encoded(text)), text);
        }
        assert_eq!(decoded("a+b%20c"), "a b c");
        assert_eq!(decoded("100%"), "100%");
        assert_eq!(decoded("%zz%4"), "%zz%4");
    }

    #[test]
    fn the_challenge_is_the_sha_256_of_the_verifier_s_text() {
        assert_eq!(
            challenge("abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        let (first, second) = (secret(32).unwrap(), secret(32).unwrap());
        assert_eq!(first.len(), 64);
        assert!(
            first
                .bytes()
                .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        );
        assert_ne!(first, second);
    }

    #[test]
    fn only_the_browser_coming_back_from_this_sign_in_counts() {
        let head = |target: &str| format!("GET {target} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        assert_eq!(
            came(&head("/?code=abc%2D1&state=s1"), "s1"),
            Came::Code("abc-1".to_owned())
        );
        assert_eq!(
            came(&head("/?state=s1&code=abc"), "s1"),
            Came::Code("abc".to_owned())
        );
        assert_eq!(
            came(&head("/?error=cancelled&state=s1"), "s1"),
            Came::Declined
        );
        for other in [
            "/?code=abc&state=s2",
            "/?code=abc",
            "/?code=&state=s1",
            "/?error=other&state=s1",
            "/favicon.ico",
            "/callback?code=abc&state=s1",
            "/",
        ] {
            assert_eq!(came(&head(other), "s1"), Came::Other, "{other}");
        }
        let long = format!("/?code={}&state=s1", "c".repeat(MOST_CODE + 1));
        assert_eq!(came(&head(&long), "s1"), Came::Other);
        assert_eq!(
            came("POST /?code=abc&state=s1 HTTP/1.1\r\n\r\n", "s1"),
            Came::Other
        );
        assert_eq!(came("", "s1"), Came::Other);
    }

    #[test]
    fn a_session_is_kept_for_its_owner_only_and_forgotten() {
        let state = std::env::temp_dir().join(format!("openware-account-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&state);
        assert_eq!(load(&state), None);
        let kept = Kept {
            site: "https://openware.example".to_owned(),
            token: "secret-token".to_owned(),
            account: Account {
                user: user("Grace Hopper", "openware"),
                email: Some("grace@example.com".to_owned()),
            },
        };
        keep(&state, &kept).unwrap();
        assert_eq!(load(&state), Some(kept.clone()));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(file(&state))
                .unwrap()
                .permissions()
                .mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        assert!(!format!("{kept:?}").contains("secret-token"));
        let names: Vec<_> = std::fs::read_dir(&state).unwrap().flatten().collect();
        assert_eq!(names.len(), 1, "no scratch file stays");

        std::fs::write(
            file(&state),
            r#"{"site": "https://openware.example", "token": ""}"#,
        )
        .unwrap();
        assert_eq!(load(&state), None, "a file without a session is no session");
        forget(&state);
        assert!(!file(&state).exists());
        std::fs::remove_dir_all(&state).unwrap();
    }
}
