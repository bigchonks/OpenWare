//! What the tool's spec says about each command, read from product/agents/<project>.json, and
//! how it reads as text.

use serde_json::Value;

/// The most commands named as close to one that is not there.
const CLOSEST: usize = 8;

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
        let wanted = |command: &&Value| {
            let both = format!("{} {}", text(command, "id"), text(command, "summary"));
            let both = both.to_lowercase();
            words.iter().all(|word| both.contains(word))
        };
        let lines = self.known(implemented).filter(wanted).map(line);
        lines.collect::<Vec<_>>().join("\n")
    }

    fn known<'a>(&'a self, implemented: &'a [String]) -> impl Iterator<Item = &'a Value> {
        self.commands().iter().filter(move |command| {
            implemented.is_empty() || implemented.iter().any(|known| command["id"] == **known)
        })
    }

    /// The commands with most of the words in `wanted`, one to a line. A word of an id counts
    /// most.
    fn closest(&self, implemented: &[String], wanted: &str) -> String {
        let wanted = wanted.to_lowercase();
        let mut words: Vec<&str> = Vec::new();
        for word in wanted.split(|letter: char| !letter.is_ascii_alphanumeric()) {
            if !word.is_empty() && !words.contains(&word) {
                words.push(word);
            }
        }
        let mut scored: Vec<(usize, &Value)> = self
            .known(implemented)
            .map(|command| {
                let summary = text(command, "summary").to_lowercase();
                let score = |word: &&str| {
                    let named = text(command, "id")
                        .split(['.', '-'])
                        .any(|part| part == *word);
                    usize::from(named) * 3 + usize::from(summary.contains(*word))
                };
                (words.iter().map(score).sum(), command)
            })
            .filter(|(score, _)| *score > 0)
            .collect();
        scored.sort_by_key(|(score, _)| std::cmp::Reverse(*score));
        let lines = scored
            .iter()
            .take(CLOSEST)
            .map(|(_, command)| line(command));
        lines.collect::<Vec<_>>().join("\n")
    }

    /// The list as an agent gets it. One of more than `most` characters has the ids alone. A
    /// search that finds nothing gets the commands closest to it.
    pub fn listed(&self, implemented: &[String], search: &str, most: usize) -> String {
        let list = self.list(implemented, search);
        if list.is_empty() {
            return match self.closest(implemented, search) {
                near if near.is_empty() => "There are none.".to_owned(),
                near => format!("None has all of these words. The closest:\n{near}"),
            };
        }
        if list.chars().count() <= most {
            return list;
        }
        let mut areas: Vec<(&str, Vec<&str>)> = Vec::new();
        for id in list.lines().filter_map(|line| line.split("  ").next()) {
            let (area, name) = id.split_at(id.find('.').map_or(0, |dot| dot + 1));
            match areas.iter_mut().find(|(known, _)| *known == area) {
                Some((_, names)) => names.push(name),
                None => areas.push((area, vec![name])),
            }
        }
        let lines = areas
            .iter()
            .map(|(area, names)| format!("{area} {}", names.join(", ")).trim().to_owned());
        format!(
            "The ids, by area: \"text. type, bold\" stands for text.type and text.bold.\n{}",
            lines.collect::<Vec<_>>().join("\n")
        )
    }

    /// Says that there is no command `id`, and which are close to it.
    fn missing(&self, implemented: &[String], id: &str) -> String {
        match self.closest(implemented, id) {
            near if near.is_empty() => format!("{id} is not a command"),
            near => format!("{id} is not a command. The closest:\n{near}"),
        }
    }

    /// Commands in full, and for an id that is none, those close to it. A problem when none of
    /// them is a command.
    pub fn describe_all(&self, implemented: &[String], ids: &[&str]) -> Result<String, String> {
        let texts = ids.iter().map(|id| {
            self.describe(id)
                .unwrap_or_else(|| self.missing(implemented, id))
        });
        let text = texts.collect::<Vec<_>>().join("\n\n");
        match ids.iter().any(|id| self.command(id).is_some()) {
            true => Ok(text),
            false => Err(text),
        }
    }

    /// What an agent should know of a problem it met with a command: how to call it, or which
    /// there are.
    pub fn helped(&self, implemented: &[String], id: &str, problem: &str) -> String {
        match self.describe(id) {
            Some(text) => format!("{problem}\nThe command:\n{text}"),
            None => self.missing(implemented, id),
        }
    }

    /// Names the arguments given that the command does not list.
    pub fn ignored(&self, id: &str, args: &Value) -> Option<String> {
        let command = self.command(id)?;
        let names = command["args"].as_array().map_or(&[][..], Vec::as_slice);
        let wrong: Vec<&str> = args
            .as_object()?
            .keys()
            .filter(|given| !names.iter().any(|arg| arg["name"] == ***given))
            .map(String::as_str)
            .collect();
        (!wrong.is_empty()).then(|| {
            format!(
                "{id} lists no argument {}, so it was probably ignored. The command:\n{}",
                wrong.join(", "),
                self.describe(id).unwrap_or_default()
            )
        })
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

fn line(command: &Value) -> String {
    let (id, summary) = (text(command, "id"), text(command, "summary"));
    format!("{id}  {}", first_sentence(summary))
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
