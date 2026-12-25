//! What the assistant asks of an installed app, answered by the app's own open window. The window
//! of a browser app takes the page's bytes as they are. A native tool has a Model Context Protocol
//! server of its own (`<app> mcp`), which works in its open window once the person has let agents
//! in: there this module speaks for the page.
//!
//! A message is one line of JSON and then the bytes of the files it names, in order
//! (`apps/shell/src/services/app-link.ts`).

use std::collections::HashMap;
use std::io::{self, BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Arc, LazyLock, Mutex, PoisonError};
use std::time::{Duration, Instant, SystemTime};

use openware_native::agent::live;
use openware_native::single;
use openware_window::bundle::Bundle;
use serde_json::{Value, json};

use super::probe;

/// The longest one answer takes.
const ANSWER: Duration = Duration::from_secs(300);
/// How long an app has to open its window.
const START: Duration = Duration::from_secs(60);
/// What a call meets while no window listens yet.
const NOT_THERE: [io::ErrorKind; 2] = [
    io::ErrorKind::NotConnected,
    io::ErrorKind::ConnectionRefused,
];
const RETRY: Duration = Duration::from_millis(200);

/// How an installed app is reached.
#[derive(Clone)]
enum Reach {
    /// The window of a browser app.
    Window,
    /// A native tool, by the name it keeps its agent files under, which need not be its id.
    Tool(String),
}

type Known = HashMap<PathBuf, (SystemTime, Reach)>;

/// What is known of the program, asked again when an update changed it.
fn reach(id: &str, program: &Path) -> Reach {
    static KNOWN: LazyLock<Mutex<Known>> = LazyLock::new(Mutex::default);
    let changed = std::fs::metadata(program).and_then(|facts| facts.modified());
    let known = || KNOWN.lock().unwrap_or_else(PoisonError::into_inner);
    if let (Ok(changed), Some((at, reach))) = (&changed, known().get(program))
        && at == changed
    {
        return reach.clone();
    }
    let reach = if Bundle::open(program).is_ok() {
        Reach::Window
    } else {
        Reach::Tool(probe::agent_name_of(program).unwrap_or_else(|| id.to_owned()))
    };
    if let Ok(changed) = changed {
        known().insert(program.to_owned(), (changed, reach.clone()));
    }
    reach
}

/// Where the app keeps the claim of its window.
fn folder(id: &str, reach: &Reach) -> PathBuf {
    match reach {
        Reach::Window => live::home(openware_window::ID).join(id),
        Reach::Tool(_) => live::home(id),
    }
}

/// Whether the program is the window of a browser app, and not a native tool.
pub fn is_window(program: &Path) -> bool {
    Bundle::open(program).is_ok()
}

/// Whether the app's window is open, whoever opened it.
pub fn is_open(id: &str, program: &Path) -> bool {
    single::is_open(&folder(id, &reach(id, program)))
}

fn problem(text: &str) -> Vec<u8> {
    let mut line = json!({"ok": false, "error": text}).to_string().into_bytes();
    line.push(b'\n');
    line
}

fn closed() -> Vec<u8> {
    problem("The app is not open")
}

/// Tries `work` until it gives something, while the app starts.
fn while_starting<T>(mut work: impl FnMut() -> Option<T>) -> Option<T> {
    let began = Instant::now();
    loop {
        if let Some(done) = work() {
            return Some(done);
        }
        if began.elapsed() > START {
            return None;
        }
        std::thread::sleep(RETRY);
    }
}

/// A native tool's server and the folder it exchanges files in.
struct Server {
    child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    folder: PathBuf,
    next: u64,
    about: String,
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
        let _ = std::fs::remove_dir_all(&self.folder);
    }
}

impl Server {
    fn start(program: &Path, folder: PathBuf) -> io::Result<Self> {
        std::fs::create_dir_all(&folder)?;
        let mut command = Command::new(program);
        command
            .arg("mcp")
            .current_dir(&folder)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(NO_WINDOW);
        }
        let mut child = command.spawn()?;
        let gone = || io::Error::other("the app has no server");
        let input = child.stdin.take().ok_or_else(gone)?;
        let output = BufReader::new(child.stdout.take().ok_or_else(gone)?);
        let mut server = Self {
            child,
            input,
            output,
            folder,
            next: 0,
            about: String::new(),
        };
        let hello = json!({"protocolVersion": "2025-06-18", "capabilities": {},
            "clientInfo": {"name": "openware", "version": openware_native::version()}});
        let hello = server.request("initialize", &hello)?;
        let tools = server.request("tools/list", &json!({}))?;
        let listed = tools["tools"].as_array();
        let save = listed.and_then(|tools| tools.iter().find(|tool| tool["name"] == "save"));
        let text = |value: &Value| value.as_str().unwrap_or_default().to_owned();
        let save = save
            .map(|tool| text(&tool["description"]))
            .unwrap_or_default();
        // A version that refuses a long list has it searched instead.
        let commands = server.tool("commands", &json!({}))?.unwrap_or_default();
        server.about = format!(
            "{}\n\n{save}\n\nCommands:\n{commands}",
            text(&hello["instructions"])
        );
        Ok(server)
    }

    fn request(&mut self, method: &str, params: &Value) -> io::Result<Value> {
        self.next += 1;
        let asked = json!({"jsonrpc": "2.0", "id": self.next, "method": method, "params": params});
        writeln!(self.input, "{asked}")?;
        self.input.flush()?;
        let mut line = String::new();
        if self.output.read_line(&mut line)? == 0 {
            return Err(io::Error::other("the app has closed"));
        }
        let mut answer: Value = serde_json::from_str(&line)?;
        Ok(answer["result"].take())
    }

    /// Calls a tool of the server: its text, or the problem it names.
    fn tool(&mut self, name: &str, given: &Value) -> io::Result<Result<String, String>> {
        let answer = self.request("tools/call", &json!({"name": name, "arguments": given}))?;
        let text = answer["content"][0]["text"]
            .as_str()
            .unwrap_or_default()
            .to_owned();
        Ok(if answer["isError"] == true {
            Err(text)
        } else {
            Ok(text)
        })
    }

    /// Writes the files of a message for the tool to open, and gives their paths.
    fn take(&self, files: &[Value], mut bytes: &[u8]) -> io::Result<Vec<PathBuf>> {
        let mut paths = Vec::new();
        for file in files {
            let size = file["size"]
                .as_u64()
                .and_then(|size| usize::try_from(size).ok());
            let part = size.and_then(|size| bytes.split_at_checked(size));
            let (part, rest) = part.ok_or_else(|| io::Error::other("a file is cut short"))?;
            let name = file["name"].as_str().unwrap_or("file");
            let path = openware_native::handoff::file_in(&self.folder, name)?;
            std::fs::write(&path, part)?;
            paths.push(path);
            bytes = rest;
        }
        Ok(paths)
    }

    /// Answers one call of the page.
    fn call(&mut self, asked: &Value, bytes: &[u8]) -> io::Result<Vec<u8>> {
        let files = asked["files"].as_array().cloned().unwrap_or_default();
        let paths = json!(self.take(&files, bytes)?);
        let answer = match asked["op"].as_str().unwrap_or_default() {
            // A native tool opens on an empty document.
            "fresh" => Ok("true".to_owned()),
            "about" => Ok(self.about.clone()),
            "run" => {
                let mut args = asked["args"].as_object().cloned().unwrap_or_default();
                if !files.is_empty() {
                    args.insert("files".to_owned(), paths);
                }
                self.tool("run", &json!({"command": asked["command"], "args": args}))?
            }
            "open" => self.tool("open", &json!({"files": paths}))?,
            "save" => return self.save(&asked["options"]),
            op => self.tool(op, asked)?,
        };
        Ok(match answer {
            Ok(text) => {
                let mut line = json!({"ok": true, "result": text}).to_string().into_bytes();
                line.push(b'\n');
                line
            }
            Err(text) => problem(&text),
        })
    }

    /// Has the tool save, and gives the file it wrote.
    fn save(&mut self, options: &Value) -> io::Result<Vec<u8>> {
        let path = self.folder.join("saved");
        let options = if options.is_null() {
            &json!({})
        } else {
            options
        };
        match self.tool("save", &json!({"path": path, "options": options}))? {
            Err(text) => Ok(problem(&text)),
            Ok(text) => {
                // "Saved <path> (<name>)", where the name may have brackets of its own.
                let said = format!("Saved {} (", path.display());
                let named = text
                    .strip_prefix(&said)
                    .and_then(|name| name.strip_suffix(')'));
                let name = named.filter(|name| !name.is_empty()).unwrap_or("Untitled");
                let bytes = std::fs::read(&path)?;
                let _ = std::fs::remove_file(&path);
                let file = json!({"name": name, "size": bytes.len()});
                let line = json!({"ok": true, "file": file}).to_string();
                Ok([line.as_bytes(), b"\n", &bytes].concat())
            }
        }
    }
}

/// The links to the apps that the assistant works in.
pub struct Links {
    folder: PathBuf,
    servers: Mutex<HashMap<String, Arc<Mutex<Server>>>>,
}

impl Links {
    /// `folder` is the Openware app's own, where files on their way to a native tool wait.
    pub fn new(folder: &Path) -> Self {
        Self {
            folder: folder.join("assistant"),
            servers: Mutex::default(),
        }
    }

    /// Whether the assistant may work in the app: always in a browser app's window, and in a
    /// native tool once the person has let agents in.
    pub fn allowed(id: &str, program: &Path) -> bool {
        match reach(id, program) {
            Reach::Window => true,
            Reach::Tool(name) => live::allowed(&name),
        }
    }

    pub fn allow(id: &str, program: &Path) -> io::Result<()> {
        match reach(id, program) {
            Reach::Window => Ok(()),
            Reach::Tool(name) => live::allow(&name, true),
        }
    }

    /// Asks the open window of the app `id`, whose program is at `program`, and waits for it to
    /// open when it was just started. The answer is always a message, which may name a problem.
    pub fn ask(&self, id: &str, program: &Path, message: &[u8]) -> Vec<u8> {
        let reach = reach(id, program);
        let folder = folder(id, &reach);
        let Reach::Tool(name) = reach else {
            let answer = while_starting(|| match single::call(&folder, message, ANSWER) {
                Ok(answer) => Some(answer),
                Err(error) if NOT_THERE.contains(&error.kind()) => None,
                // The window has the call: asking again could do the work twice.
                Err(_) => Some(problem("The app did not answer")),
            });
            return answer.unwrap_or_else(closed);
        };
        let end = message.iter().position(|byte| *byte == b'\n');
        let (line, bytes) = message.split_at(end.unwrap_or(message.len()));
        let bytes = bytes.get(1..).unwrap_or_default();
        let Ok(asked) = serde_json::from_slice::<Value>(line) else {
            return problem("That is no call");
        };
        let Some(server) = self.server(id, &name, program) else {
            return closed();
        };
        let answer = server
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .call(&asked, bytes);
        answer.unwrap_or_else(|error| {
            // A server that broke off is started anew for the next call.
            self.servers().remove(id);
            problem(&error.to_string())
        })
    }

    fn servers(&self) -> std::sync::MutexGuard<'_, HashMap<String, Arc<Mutex<Server>>>> {
        self.servers.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The server of a native tool whose window is open, started when it is first needed.
    fn server(&self, id: &str, name: &str, program: &Path) -> Option<Arc<Mutex<Server>>> {
        if !single::is_open(&live::home(id)) {
            // What an earlier window was asked is of no use to the next one.
            self.servers().remove(id);
        }
        if let Some(server) = self.servers().get(id) {
            return Some(Arc::clone(server));
        }
        // Without the window the server would work in a document nobody sees.
        while_starting(|| live::connect(name).map(drop))?;
        let server = Server::start(program, self.folder.join(id)).ok()?;
        let server = Arc::new(Mutex::new(server));
        self.servers().insert(id.to_owned(), Arc::clone(&server));
        Some(server)
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    /// A native tool's server as `openware_native::agent` answers.
    const TOOL: &str = r#"#!/bin/sh
say() { printf '{"jsonrpc":"2.0","id":1,"result":%s}\n' "$1"; }
text() { say "{\"content\":[{\"type\":\"text\",\"text\":\"$1\"}],\"isError\":${2:-false}}"; }
while read -r line; do
  case "$line" in
    *'"initialize"'*) say '{"serverInfo":{"name":"wave"},"instructions":"Edits sound."}' ;;
    *tools/list*) say '{"tools":[{"name":"run"},{"name":"save","description":"Writes WAV."}]}' ;;
    *'"name":"save"'*) printf 'RIFF\n1' > saved; text "Saved $PWD/saved (take (1).wav)" ;;
    *'"name":"open"'*) text "Opened $(cat handoff/*/a.txt)" ;;
    *'"name":"run"'*) text 'Select some audio first' true ;;
    *) text 'a tone' ;;
  esac
done
"#;

    fn parts(answer: &[u8]) -> Option<(Value, &[u8])> {
        let end = answer.iter().position(|byte| *byte == b'\n')?;
        let head = serde_json::from_slice(&answer[..end]).ok()?;
        Some((head, &answer[end + 1..]))
    }

    #[test]
    fn a_native_tool_answers_the_page_through_its_server() {
        let root = std::env::temp_dir().join(format!("openware-link-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let program = root.join("wave-editor");
        std::fs::write(&program, TOOL).unwrap();
        std::fs::set_permissions(&program, std::fs::Permissions::from_mode(0o755)).unwrap();

        assert!(!is_window(&program));
        assert_eq!(probe::agent_name_of(&program).as_deref(), Some("wave"));

        let mut server = Server::start(&program, root.join("work")).unwrap();
        let mut ask = |asked: Value, bytes: &[u8]| server.call(&asked, bytes).unwrap();
        let about = ask(json!({"op": "about"}), b"");
        assert_eq!(
            parts(&about).unwrap().0["result"],
            "Edits sound.\n\nWrites WAV.\n\nCommands:\na tone"
        );
        let refused = ask(json!({"op": "run", "command": "effect.fade"}), b"");
        assert_eq!(
            parts(&refused).unwrap().0,
            json!({"ok": false, "error": "Select some audio first"})
        );
        let files = json!([{"name": "a.txt", "size": 5}]);
        let opened = ask(json!({"op": "open", "files": files}), b"hello");
        assert_eq!(parts(&opened).unwrap().0["result"], "Opened hello");
        let saved = ask(json!({"op": "save"}), b"");
        assert_eq!(
            parts(&saved).unwrap(),
            (
                json!({"ok": true, "file": {"name": "take (1).wav", "size": 6}}),
                &b"RIFF\n1"[..]
            )
        );
        drop(server);
        std::fs::remove_dir_all(&root).unwrap();
    }
}
