//! The open window, served to agents on this machine. While the person allows it, the tool's
//! window listens on a local port, and `<tool> mcp` works in that window instead of a session of
//! its own: what the agent does shows in the window as it happens.
//!
//! Only this machine can connect, and only a program that can read the token file in the
//! person's own folder: each side proves it holds the token before anything is asked. What every
//! agent asks is written to a log beside the token.

use super::picture;
use super::session::Answer;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::time::{Duration, Instant};

const ALLOWED: &str = "agents-allowed";
const CONNECTION: &str = "agent.json";
const TOKEN: &str = "agent.token";
const LOG: &str = "agent.log";
/// The log starts again once it is this long.
const MOST_LOG: u64 = 1_000_000;
/// How long a connection waits for the window to answer, and for a picture of it.
const ANSWER: Duration = Duration::from_secs(120);

/// The folder the tool keeps its agent files in: the person's own, which no other user reads.
/// `OPENWARE_AGENT_HOME` names another, for tests.
pub fn home(tool: &str) -> PathBuf {
    let var = |name: &str| std::env::var_os(name).filter(|value| !value.is_empty());
    if let Some(folder) = var("OPENWARE_AGENT_HOME") {
        return PathBuf::from(folder);
    }
    let base = if cfg!(windows) {
        var("LOCALAPPDATA").map(PathBuf::from)
    } else {
        var("XDG_STATE_HOME")
            .map(PathBuf::from)
            .or_else(|| var("HOME").map(|home| PathBuf::from(home).join(".local/state")))
    };
    base.unwrap_or_else(std::env::temp_dir).join(tool)
}

/// Whether the person lets agents use the tool's open window. Off until they switch it on.
pub fn allowed(tool: &str) -> bool {
    home(tool).join(ALLOWED).is_file()
}

/// A [`Live`] and its switch in `folder` instead of the tool's own, for tests.
#[cfg(test)]
pub(super) fn switch(folder: &Path, on: bool) {
    std::fs::create_dir_all(folder).unwrap();
    match on {
        true => std::fs::write(folder.join(ALLOWED), "").unwrap(),
        false => std::fs::remove_file(folder.join(ALLOWED)).unwrap(),
    }
}

/// Switches agents' use of the open window on or off, as the tool's preferences do.
pub fn allow(tool: &str, on: bool) -> std::io::Result<()> {
    let (folder, file) = (home(tool), home(tool).join(ALLOWED));
    match on {
        true => std::fs::create_dir_all(folder).and_then(|()| std::fs::write(file, "")),
        false if file.exists() => std::fs::remove_file(file),
        false => Ok(()),
    }
}

fn random_hex() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|error| error.to_string())?;
    Ok(hex(&bytes))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// HMAC-SHA256 of `message` under `key`, as hex.
fn proof(key: &str, message: &str) -> String {
    let mut block = [0u8; 64];
    let key = key.as_bytes();
    match key.len() > 64 {
        true => block[..32].copy_from_slice(&Sha256::digest(key)),
        false => block[..key.len()].copy_from_slice(key),
    }
    let pad = |with: u8| block.map(|byte| byte ^ with);
    let inner = Sha256::new()
        .chain_update(pad(0x36))
        .chain_update(message)
        .finalize();
    hex(&Sha256::new()
        .chain_update(pad(0x5c))
        .chain_update(inner)
        .finalize())
}

fn said(side: &str, client: &str, server: &str) -> String {
    format!("openware-agent-v1 {side}\n{client}\n{server}")
}

/// The window's token: the one its folder holds, or a new one that only its owner can read.
fn token(folder: &Path) -> Result<String, String> {
    let file = folder.join(TOKEN);
    if let Ok(found) = std::fs::read_to_string(&file)
        && found.trim().len() == 64
    {
        return Ok(found.trim().to_owned());
    }
    let token = random_hex()?;
    std::fs::create_dir_all(folder).map_err(|error| error.to_string())?;
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let written = options
        .open(&file)
        .and_then(|mut file| file.write_all(token.as_bytes()));
    written.map_err(|error| format!("{}: {error}", file.display()))?;
    Ok(token)
}

fn line(stream: &mut BufReader<TcpStream>) -> Option<Value> {
    let mut text = String::new();
    match stream.read_line(&mut text) {
        Ok(read) if read > 0 => serde_json::from_str(&text).ok(),
        _ => None,
    }
}

fn send(stream: &mut TcpStream, value: &Value) -> bool {
    writeln!(stream, "{value}")
        .and_then(|()| stream.flush())
        .is_ok()
}

/// One request an agent's connection has for the window, and where its answer goes.
struct Request {
    line: String,
    reply: Sender<String>,
}

/// What a connection needs of the window it serves.
#[derive(Clone)]
struct Window {
    folder: PathBuf,
    token: String,
    context: egui::Context,
    requests: Sender<Request>,
}

impl Window {
    /// Each side proves it holds the token: the window first, so a program that only took the
    /// port learns nothing from a client.
    fn greeted(&self, reader: &mut BufReader<TcpStream>, writer: &mut TcpStream) -> Option<()> {
        let hello = line(reader)?;
        let client = hello["nonce"].as_str()?.to_owned();
        let server = random_hex().ok()?;
        let mine = proof(&self.token, &said("server", &client, &server));
        send(writer, &json!({"nonce": server, "proof": mine})).then_some(())?;
        let theirs = line(reader)?;
        let proven =
            theirs["proof"].as_str()? == proof(&self.token, &said("client", &client, &server));
        send(writer, &json!({"ok": proven})).then_some(())?;
        proven.then_some(())
    }

    fn note(&self, request: &Value) {
        let file = self.folder.join(LOG);
        if std::fs::metadata(&file).is_ok_and(|found| found.len() > MOST_LOG) {
            // An old log is given up for the new one: it is a record, not something to keep forever.
            let _ = std::fs::remove_file(&file);
        }
        let seconds = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |since| since.as_secs());
        // What was asked, without what the request does not carry.
        let mut what = json!({"at": seconds});
        for part in ["op", "command", "args", "files", "path"] {
            if !request[part].is_null() {
                what[part] = request[part].clone();
            }
        }
        let opened = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(file);
        if let Ok(mut log) = opened {
            // A full disk loses the record, not the person's work.
            let _ = writeln!(log, "{what}");
        }
    }

    /// A picture of the window as it is drawn next, as PNG in base64.
    fn picture(&self) -> Result<Value, String> {
        let (taken, image) = mpsc::channel();
        let callback = egui::ScreenshotCallback::new(move |image| {
            // The connection may have gone by the time the picture is there.
            let _ = taken.send(image);
        });
        self.context
            .send_viewport_cmd(egui::ViewportCommand::Screenshot(callback));
        self.context.request_repaint();
        let image = image
            .recv_timeout(ANSWER)
            .map_err(|_| "The window drew no picture".to_owned())?;
        let pixels: Vec<u8> = image
            .pixels
            .iter()
            .flat_map(|pixel| pixel.to_array())
            .collect();
        Ok(json!(picture::base64(&picture::png(image.size, &pixels))))
    }

    fn answer(&self, text: String, request: &Value) -> String {
        self.note(request);
        if request["op"] == "screenshot" {
            return match self.picture() {
                Ok(result) => json!({"id": request["id"], "ok": true, "result": result}),
                Err(error) => json!({"id": request["id"], "ok": false, "error": error}),
            }
            .to_string();
        }
        let (reply, answer) = mpsc::channel();
        let closed = || {
            json!({"id": request["id"], "ok": false, "error": "The window has closed."}).to_string()
        };
        if self.requests.send(Request { line: text, reply }).is_err() {
            return closed();
        }
        self.context.request_repaint();
        answer.recv_timeout(ANSWER).unwrap_or_else(|_| closed())
    }

    fn serve(self, stream: TcpStream) {
        let Ok(mut writer) = stream.try_clone() else {
            return;
        };
        let mut reader = BufReader::new(stream);
        if self.greeted(&mut reader, &mut writer).is_none() {
            return;
        }
        let mut text = String::new();
        while reader.read_line(&mut text).is_ok_and(|read| read > 0) {
            let request: Value = serde_json::from_str(&text).unwrap_or_default();
            let answer = self.answer(std::mem::take(&mut text), &request);
            if writeln!(writer, "{answer}")
                .and_then(|()| writer.flush())
                .is_err()
            {
                return;
            }
        }
    }
}

/// The window's listener, which ends when this is dropped.
struct Listening {
    stop: Arc<AtomicBool>,
    file: PathBuf,
}

impl Drop for Listening {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        // Nothing listens any more; a file left behind names a port nobody answers on.
        let _ = std::fs::remove_file(&self.file);
    }
}

fn listen(window: Window) -> Result<Listening, String> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|error| error.to_string())?;
    listener
        .set_nonblocking(true)
        .map_err(|error| error.to_string())?;
    let port = listener
        .local_addr()
        .map_err(|error| error.to_string())?
        .port();
    let file = window.folder.join(CONNECTION);
    let connection = json!({"version": 1, "pid": std::process::id(), "port": port});
    std::fs::write(&file, connection.to_string()).map_err(|error| error.to_string())?;
    let stop = Arc::new(AtomicBool::new(false));
    let stopped = Arc::clone(&stop);
    std::thread::spawn(move || {
        while !stopped.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, _)) => {
                    let window = window.clone();
                    // A connection answers one request at a time, so it blocks as it reads.
                    if stream.set_nonblocking(false).is_ok() {
                        std::thread::spawn(move || window.serve(stream));
                    }
                }
                Err(_) => std::thread::sleep(Duration::from_millis(100)),
            }
        }
    });
    Ok(Listening { stop, file })
}

/// The tool's open window, as agents reach it. A tool makes one beside its session and calls
/// [`Live::pump`] in every frame.
pub struct Live {
    folder: PathBuf,
    listening: Option<Listening>,
    looked: Option<Instant>,
    requests: Receiver<Request>,
    sender: Sender<Request>,
}

impl Live {
    pub fn new(tool: &str) -> Self {
        Self::at(home(tool))
    }

    /// The window of a tool that keeps its agent files in `folder`.
    pub(super) fn at(folder: PathBuf) -> Self {
        let (sender, requests) = mpsc::channel();
        Self {
            folder,
            listening: None,
            looked: None,
            requests,
            sender,
        }
    }

    /// Starts or stops listening as the person's switch says, looked at once a second.
    fn follow_switch(&mut self, context: &egui::Context) {
        if self
            .looked
            .is_some_and(|at| at.elapsed() < Duration::from_secs(1))
        {
            return;
        }
        self.looked = Some(Instant::now());
        match (
            self.folder.join(ALLOWED).is_file(),
            self.listening.is_some(),
        ) {
            (true, false) => {
                let folder = self.folder.clone();
                // A window that cannot listen works as it did: agents get sessions of their own.
                self.listening = token(&folder).ok().and_then(|token| {
                    let requests = self.sender.clone();
                    listen(Window {
                        folder,
                        token,
                        context: context.clone(),
                        requests,
                    })
                    .ok()
                });
            }
            (false, true) => self.listening = None,
            _ => {}
        }
        // The switch is looked at again even when nothing else redraws the window.
        context.request_repaint_after(Duration::from_secs(1));
    }

    /// Looks at the switch in the next frame, not a second from the last look, for tests.
    #[cfg(test)]
    pub(super) fn look_again(&mut self) {
        self.looked = None;
    }

    /// Answers what agents have asked since the last frame, in the window's own session, and
    /// follows the person's switch. `answer` is the tool's answer to one request of the headless
    /// line protocol, as [`super::run`] takes it.
    pub fn pump(&mut self, context: &egui::Context, answer: Answer) {
        self.follow_switch(context);
        while let Ok(request) = self.requests.try_recv() {
            // An agent that has gone does not need its answer.
            let _ = request.reply.send(answer(&request.line));
        }
    }
}

/// A connection to the tool's open window.
pub struct Remote {
    reader: BufReader<TcpStream>,
    writer: TcpStream,
}

impl Remote {
    /// The window's answer to one request line. A window that has gone answers with a problem.
    pub fn ask(&mut self, request: &str) -> String {
        let sent = writeln!(self.writer, "{request}").and_then(|()| self.writer.flush());
        let mut answer = String::new();
        match sent.and_then(|()| self.reader.read_line(&mut answer)) {
            Ok(read) if read > 0 => answer,
            _ => {
                let id = serde_json::from_str::<Value>(request)
                    .map_or(Value::Null, |value| value["id"].clone());
                json!({"id": id, "ok": false, "error": "The window has closed."}).to_string()
            }
        }
    }
}

/// Connects to the tool's open window, when there is one that lets agents in and it proves it
/// holds the token.
pub fn connect(tool: &str) -> Option<Remote> {
    connect_at(&home(tool))
}

pub(super) fn connect_at(folder: &Path) -> Option<Remote> {
    let connection: Value =
        serde_json::from_str(&std::fs::read_to_string(folder.join(CONNECTION)).ok()?).ok()?;
    let token = std::fs::read_to_string(folder.join(TOKEN))
        .ok()?
        .trim()
        .to_owned();
    let port = u16::try_from(connection["port"].as_u64()?).ok()?;
    let address = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    let mut writer = TcpStream::connect_timeout(&address, Duration::from_secs(2)).ok()?;
    let mut reader = BufReader::new(writer.try_clone().ok()?);
    let client = random_hex().ok()?;
    send(&mut writer, &json!({"nonce": client})).then_some(())?;
    let hello = line(&mut reader)?;
    let server = hello["nonce"].as_str()?;
    (hello["proof"].as_str()? == proof(&token, &said("server", &client, server))).then_some(())?;
    send(
        &mut writer,
        &json!({"proof": proof(&token, &said("client", &client, server))}),
    )
    .then_some(())?;
    (line(&mut reader)?["ok"] == true).then_some(Remote { reader, writer })
}
