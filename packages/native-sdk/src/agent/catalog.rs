//! What the tool's spec says about each command, read from product/agents/<project>.json, and
//! how it reads as text.

use serde_json::Value;

pub struct Catalog {
    data: Value,
}

impl Catalog {
    /// The catalog a tool embeds. One that is not JSON reads as a tool with no commands.
    pub fn parse(text: &str) -> Self {
        Self {
            data: serde_json::from_str(text).unwrap_or_default(),
        }
    }

    pub fn about(&self) -> &str {
        self.data["about"].as_str().unwrap_or_default()
    }

    pub fn commands(&self) -> &[Value] {
        self.data["commands"].as_array().map_or(&[], Vec::as_slice)
    }

    pub fn command(&self, id: &str) -> Option<&Value> {
        self.commands().iter().find(|command| command["id"] == id)
    }

    pub fn save_options(&self) -> &[Value] {
        self.data["save"].as_array().map_or(&[], Vec::as_slice)
    }

    /// The commands among `implemented` whose id or summary holds every word of `search`, one to
    /// a line: the id, then the first sentence of what it does.
    pub fn list(&self, implemented: &[String], search: &str) -> String {
        let words: Vec<String> = search.split_whitespace().map(str::to_lowercase).collect();
        let lines = self.commands().iter().filter_map(|command| {
            let (id, summary) = (text(command, "id"), text(command, "summary"));
            let known = implemented.is_empty() || implemented.iter().any(|known| known == id);
            let both = format!("{id} {summary}").to_lowercase();
            let wanted = words.iter().all(|word| both.contains(word));
            (known && wanted).then(|| format!("{id}  {}", first_sentence(summary)))
        });
        lines.collect::<Vec<_>>().join("\n")
    }

    /// A command in full: what it does, each argument and what it resolves with.
    pub fn describe(&self, id: &str) -> Option<String> {
        let command = self.command(id)?;
        let mut lines = vec![id.to_owned(), format!("  {}", text(command, "summary"))];
        let args = command["args"].as_array().map_or(&[][..], Vec::as_slice);
        if !args.is_empty() {
            lines.push("  Arguments:".to_owned());
            lines.extend(args.iter().map(|arg| format!("    {}", argument(arg))));
        }
        if let Some(result) = command["result"].as_str() {
            lines.push(format!("  Result: {result}"));
        }
        Some(lines.join("\n"))
    }

    /// The options of saving, one to a line.
    pub fn save_text(&self) -> String {
        let lines = self.save_options().iter().map(argument);
        lines.collect::<Vec<_>>().join("\n")
    }
}

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap_or_default()
}

fn first_sentence(summary: &str) -> &str {
    summary.split_once(". ").map_or(summary, |(first, _)| first)
}

/// An argument on one line: its name, what is known of its type, default, range and options,
/// then what it holds.
fn argument(arg: &Value) -> String {
    let mut facts = Vec::new();
    if let Some(kind) = arg["type"].as_str() {
        facts.push(kind.to_owned());
    }
    if !arg["default"].is_null() {
        facts.push(format!("default {}", arg["default"]));
    }
    if !arg["min"].is_null() && !arg["max"].is_null() {
        facts.push(format!("{} to {}", arg["min"], arg["max"]));
    }
    if let Some(options) = arg["options"].as_array() {
        let options: Vec<_> = options.iter().filter_map(Value::as_str).collect();
        facts.push(format!("one of {}", options.join(", ")));
    }
    let facts = match facts.is_empty() {
        true => String::new(),
        false => format!(" ({})", facts.join("; ")),
    };
    format!("{}{facts}: {}", text(arg, "name"), text(arg, "about"))
}
