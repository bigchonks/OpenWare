//! One session of the tool, asked through the headless line protocol
//! (packages/tool-sdk/src/headless/index.ts), with the folders its files may be in.

use serde_json::{Value, json};
use std::path::{Path, PathBuf};

/// A tool's answer to one request of the headless line protocol: a line of JSON in, a line out.
pub type Answer<'a> = &'a mut dyn FnMut(&str) -> String;

pub struct Session<'a> {
    answer: Answer<'a>,
    next: u64,
    /// The folders a file has to be in, or none when any file will do.
    folders: Option<Vec<PathBuf>>,
    /// Whether the session is the one of a window the person has open.
    window: bool,
}

impl<'a> Session<'a> {
    /// A session that reads and writes any file its caller names, as a person at a command line
    /// expects.
    pub fn new(answer: Answer<'a>) -> Self {
        Self {
            answer,
            next: 1,
            folders: None,
            window: false,
        }
    }

    /// Marks the session as the one of a window the person has open, which can be pictured.
    pub fn in_window(mut self) -> Self {
        self.window = true;
        self
    }

    pub fn is_window(&self) -> bool {
        self.window
    }

    /// A picture of the open window, as a PNG file in base64.
    pub fn screenshot(&mut self) -> Result<Value, String> {
        match self.window {
            true => self.request(json!({"op": "screenshot"})),
            false => Err("There is no window to picture: this session has none.".to_owned()),
        }
    }

    /// Keeps the session's files inside `folders`, for a caller that chooses paths by itself.
    pub fn within(mut self, folders: Vec<PathBuf>) -> Self {
        let real = |folder: PathBuf| folder.canonicalize().unwrap_or(folder);
        self.folders = Some(folders.into_iter().map(real).collect());
        self
    }

    fn request(&mut self, mut body: Value) -> Result<Value, String> {
        body["id"] = json!(self.next);
        self.next += 1;
        let line = (self.answer)(&body.to_string());
        let response: Value = serde_json::from_str(&line)
            .map_err(|_| format!("The tool answered with something that is not JSON: {line}"))?;
        match response["ok"].as_bool() {
            Some(true) => Ok(response["result"].clone()),
            _ => Err(response["error"]
                .as_str()
                .unwrap_or("The tool gave no reason")
                .to_owned()),
        }
    }

    /// `given` as a full path, refused when it is outside the session's folders. A file that
    /// does not exist yet, as one about to be saved, is judged by its folder.
    fn path(&self, given: &str) -> Result<PathBuf, String> {
        let path = std::path::absolute(given).map_err(|error| format!("{given}: {error}"))?;
        let Some(folders) = &self.folders else {
            return Ok(path);
        };
        let parent = path.parent().unwrap_or(Path::new("/"));
        let real = path.canonicalize().or_else(|_| {
            let name = path.file_name().unwrap_or_default();
            parent.canonicalize().map(|folder| folder.join(name))
        });
        match real {
            Ok(real) if folders.iter().any(|folder| real.starts_with(folder)) => Ok(real),
            _ => Err(format!(
                "{given} is outside the folders this server may use: {}. Start it with --dir <folder> to add one.",
                folders
                    .iter()
                    .map(|folder| folder.display().to_string())
                    .collect::<Vec<_>>()
                    .join(", ")
            )),
        }
    }

    /// A list of paths as the protocol's files: each with its name and its full path.
    fn files(&self, paths: &Value) -> Result<Value, String> {
        let list = paths
            .as_array()
            .ok_or("files is a list of file paths, such as [\"song.wav\"]")?;
        let file = |given: &Value| {
            let given = given.as_str().ok_or("each file is a path, as text")?;
            let path = self.path(given)?;
            let name = path.file_name().unwrap_or_default().to_string_lossy();
            Ok(json!({"name": name, "path": path}))
        };
        list.iter()
            .map(file)
            .collect::<Result<Vec<_>, String>>()
            .map(Value::Array)
    }

    pub fn open(&mut self, paths: &Value) -> Result<Value, String> {
        let files = self.files(paths)?;
        self.request(json!({"op": "open", "files": files}))
    }

    /// Runs `command`. An argument named `files` is a list of paths, by the specs' convention.
    pub fn run(&mut self, command: &str, args: &Value) -> Result<Value, String> {
        let mut args = match args {
            Value::Null => json!({}),
            Value::Object(_) => args.clone(),
            _ => return Err("args is an object of argument names and values".to_owned()),
        };
        if let Some(paths) = args.get("files") {
            args["files"] = self.files(paths)?;
        }
        self.request(json!({"op": "run", "command": command, "args": args}))
    }

    pub fn state(&mut self) -> Result<Value, String> {
        self.request(json!({"op": "state"}))
    }

    /// Saves to `path` with the tool's save options and returns the name the tool gives the file.
    pub fn save(&mut self, path: &str, options: &Value) -> Result<Value, String> {
        let path = self.path(path)?;
        let options = match options {
            Value::Null => json!({}),
            options => options.clone(),
        };
        self.request(json!({"op": "save", "path": path, "options": options}))
    }

    /// The ids of the commands this build implements.
    pub fn commands(&mut self) -> Result<Vec<String>, String> {
        let found = self.request(json!({"op": "commands"}))?;
        let ids = found.as_array().map(|ids| {
            ids.iter()
                .filter_map(|id| id.as_str().map(str::to_owned))
                .collect()
        });
        Ok(ids.unwrap_or_default())
    }
}
