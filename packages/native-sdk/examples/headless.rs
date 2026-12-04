//! A reference headless session with a native tool's version and update commands and nothing
//! else. It answers the line protocol in packages/tool-sdk/src/headless/index.ts, so the owner's
//! update tests (tests/validation/<project>/updates.test.ts) run against it: it shows how a tool
//! maps the crate onto the commands and the state its spec lists.

use std::io::{self, BufRead, Write};

use openware_native::updates::{Channel, Check, Update, Updater};
use serde_json::{Value, json};

const COMMANDS: [&str; 4] = [
    "help.about",
    "help.check-for-updates",
    "updates.channel",
    "updates.install",
];

struct Session {
    tool: String,
    updater: Updater,
    channel: Channel,
    status: &'static str,
    offered: Option<Update>,
    problem: Option<String>,
}

impl Session {
    fn new(tool: String) -> Self {
        Self {
            updater: Updater::new(&tool),
            tool,
            channel: Channel::default(),
            status: "unchecked",
            offered: None,
            problem: None,
        }
    }

    fn can_install(&self) -> bool {
        self.status == "available" && self.offered.as_ref().is_some_and(Update::installable)
    }

    fn state(&self) -> Value {
        let offered = self.offered.as_ref();
        let changes: Vec<Value> = offered
            .iter()
            .flat_map(|update| &update.changes)
            .map(|change| json!({"version": change.version, "added": change.added, "fixed": change.fixed}))
            .collect();
        let disabled: &[&str] = if self.can_install() {
            &[]
        } else {
            &["updates.install"]
        };
        json!({
            "updates": {
                "installed": self.updater.current_version(),
                "channel": self.channel.as_str(),
                "status": self.status,
                "version": offered.map(|update| &update.version),
                "changes": changes,
                "installable": offered.is_some_and(Update::installable),
            },
            "disabled": disabled,
            "problem": self.problem,
        })
    }

    fn check(&mut self) -> Result<Value, String> {
        match self
            .updater
            .check(self.channel)
            .map_err(|problem| problem.to_string())?
        {
            Check::Current { .. } => {
                self.status = "current";
                self.offered = None;
            }
            Check::Available(update) => {
                self.status = "available";
                self.offered = Some(update);
            }
        }
        Ok(Value::Null)
    }

    fn install(&mut self) -> Result<Value, String> {
        if !self.can_install() {
            return Ok(Value::Null);
        }
        if let Some(update) = &self.offered {
            self.updater
                .install(update, &mut |_| {})
                .map_err(|problem| problem.to_string())?;
            self.status = "installed";
        }
        Ok(Value::Null)
    }

    fn run(&mut self, command: &str, args: &Value) -> Result<Value, String> {
        self.problem = None;
        let result = match command {
            "help.about" => Ok(json!({"name": self.tool, "version": openware_native::version()})),
            "help.check-for-updates" => self.check(),
            "updates.channel" => args["channel"]
                .as_str()
                .unwrap_or_default()
                .parse()
                .map(|channel| {
                    self.channel = channel;
                    Value::Null
                })
                .map_err(|_| "The update channel is Stable or Preview.".to_owned()),
            "updates.install" => self.install(),
            other => Err(format!("{other} is not a command of this session.")),
        };
        if let Err(problem) = &result {
            self.problem = Some(problem.clone());
        }
        result
    }

    fn answer(&mut self, request: &Value) -> Result<Value, String> {
        match request["op"].as_str().unwrap_or_default() {
            "commands" => Ok(json!(COMMANDS)),
            "state" => Ok(self.state()),
            "run" => self.run(
                request["command"].as_str().unwrap_or_default(),
                &request["args"],
            ),
            other => Err(format!("This session has no {other}.")),
        }
    }
}

fn main() -> io::Result<()> {
    let tool = std::env::var("OPENWARE_TOOL").unwrap_or_else(|_| "example".to_owned());
    let mut session = Session::new(tool);
    let mut output = io::stdout().lock();
    for line in io::stdin().lock().lines() {
        let request: Value = serde_json::from_str(&line?).unwrap_or_default();
        let response = match session.answer(&request) {
            Ok(result) => json!({"id": request["id"], "ok": true, "result": result}),
            Err(error) => json!({"id": request["id"], "ok": false, "error": error}),
        };
        writeln!(output, "{response}")?;
        output.flush()?;
    }
    Ok(())
}
