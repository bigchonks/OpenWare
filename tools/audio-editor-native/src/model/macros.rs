//! Macros: named lists of commands with their arguments, which run in order on the project or on
//! files. Fade Ends and MP3 Conversion come with the tool; the person's own follow them and are
//! kept between sessions with any changes to the two.

use crate::model::settings;
use crate::shared::json::Json;

/// The setting the macros are kept under among the settings of the tool.
const KEPT: &str = "macros";

/// The most macros kept, and the most steps a macro holds.
pub const MOST: usize = 100;

/// A step of a macro: a command id of the spec and the arguments it takes. A select.time step
/// with relativeTo project-end counts its times back from the end of the project.
#[derive(Clone, Debug, PartialEq)]
pub struct Step {
    pub command: String,
    pub args: Json,
}

impl Step {
    pub fn new(command: &str, args: Json) -> Step {
        let command = command.to_string();
        Step { command, args }
    }

    /// The step as plain data: {command, args}.
    pub fn to_json(&self) -> Json {
        let command = ("command", self.command.as_str().into());
        Json::object([command, ("args", self.args.clone())])
    }

    /// The step a {command, args} object gives, if it is one.
    pub fn read(step: &Json) -> Option<Step> {
        let command = step.get("command")?.as_str()?;
        let args = step
            .get("args")
            .cloned()
            .unwrap_or(Json::Object(Vec::new()));
        matches!(args, Json::Object(_)).then(|| Step::new(command, args))
    }
}

/// A macro: its name and its steps in order.
#[derive(Clone, Debug, PartialEq)]
pub struct Macro {
    pub name: String,
    pub steps: Vec<Step>,
}

impl Macro {
    /// Whether it is one of the macros that come with the tool, which can be restored but not
    /// removed or renamed.
    pub fn built_in(&self) -> bool {
        built_in().iter().any(|each| each.name == self.name)
    }
}

/// The macros that come with the tool: Fade Ends, which fades the first and the last second in
/// and out, and MP3 Conversion, which normalizes to -1 dB and exports as MP3.
pub fn built_in() -> Vec<Macro> {
    let span = |start: f64, end: f64| {
        let times = [("start", Json::Number(start)), ("end", Json::Number(end))];
        Json::object(times)
    };
    let mut from_end = span(-1.0, 0.0);
    crate::shared::json::set(&mut from_end, "relativeTo", "project-end".into());
    let fade_ends = vec![
        Step::new("select.all-tracks", Json::Object(Vec::new())),
        Step::new("select.time", span(0.0, 1.0)),
        Step::new("effect.fade-in", Json::Object(Vec::new())),
        Step::new("select.time", from_end),
        Step::new("effect.fade-out", Json::Object(Vec::new())),
    ];
    let peak = Json::object([("peakAmplitude", Json::Number(-1.0))]);
    let mp3_conversion = vec![
        Step::new("select.all", Json::Object(Vec::new())),
        Step::new("effect.normalize", peak),
        Step::new("save", Json::object([("format", "mp3".into())])),
    ];
    vec![
        named("Fade Ends", fade_ends),
        named("MP3 Conversion", mp3_conversion),
    ]
}

fn named(name: &str, steps: Vec<Step>) -> Macro {
    let name = name.to_string();
    Macro { name, steps }
}

/// The macros the Macro Manager lists: those that come with the tool, then the person's own.
#[derive(Clone, Debug, PartialEq)]
pub struct Macros {
    pub list: Vec<Macro>,
}

impl Default for Macros {
    fn default() -> Self {
        let list = built_in();
        Macros { list }
    }
}

impl Macros {
    /// The macros as an earlier session kept them, those that come with the tool where it kept
    /// none.
    pub fn kept() -> Macros {
        let mut macros = Macros::default();
        let kept = settings::load(KEPT).and_then(|text| Json::parse(&text).ok());
        let listed = kept.as_ref().map_or(&[][..], Json::as_array);
        for (name, steps) in listed.iter().filter_map(read_macro).take(MOST) {
            let _ = macros.save(&name, steps);
        }
        macros
    }

    /// The macros' names in order, as state().macros gives them.
    pub fn names(&self) -> Json {
        self.list.iter().map(|each| each.name.as_str()).collect()
    }

    /// The macro at `index` in the list.
    pub fn at(&self, index: usize) -> Option<&Macro> {
        self.list.get(index)
    }

    /// Saves the macro `name` with `steps`: the macro of that name gets them, or a new one is
    /// added at the end. Rejects when the list is full.
    pub fn save(&mut self, name: &str, steps: Vec<Step>) -> Result<usize, String> {
        if let Some(at) = self.list.iter().position(|each| each.name == name) {
            self.list[at].steps = steps;
            return Ok(at);
        }
        if self.list.len() >= MOST {
            return Err(format!("There can be no more than {MOST} macros."));
        }
        self.list.push(named(name, steps));
        Ok(self.list.len() - 1)
    }

    /// Removes the person's macro at `index`.
    pub fn remove(&mut self, index: usize) {
        if self.list.get(index).is_some_and(|each| !each.built_in()) {
            self.list.remove(index);
        }
    }

    /// Renames the person's macro at `index` to `name`, unless another macro has that name.
    pub fn rename(&mut self, index: usize, name: &str) -> Result<(), String> {
        if self.list.iter().any(|each| each.name == name) {
            return Err(format!("There is already a macro named {name}."));
        }
        let found = self.list.get_mut(index).filter(|each| !each.built_in());
        let renamed = found.ok_or("Only a macro of your own can be renamed.")?;
        renamed.name = name.to_string();
        Ok(())
    }

    /// Puts back the steps of the macro at `index` that comes with the tool.
    pub fn restore(&mut self, index: usize) {
        let Some(chosen) = self.list.get_mut(index) else {
            return;
        };
        let original = built_in().into_iter().find(|each| each.name == chosen.name);
        if let Some(original) = original {
            chosen.steps = original.steps;
        }
    }

    /// Keeps the macros for later sessions.
    pub fn keep(&self) {
        let each = |each: &Macro| macro_json(each);
        let list: Json = Json::Array(self.list.iter().map(each).collect());
        settings::save(KEPT, &list.to_string());
    }
}

/// A macro as plain data: {name, steps}.
fn macro_json(each: &Macro) -> Json {
    let steps = each.steps.iter().map(Step::to_json).collect();
    Json::object([("name", each.name.as_str().into()), ("steps", steps)])
}

/// The name and steps of a kept macro, if it is one.
fn read_macro(each: &Json) -> Option<(String, Vec<Step>)> {
    let name = each.get("name")?.as_str()?.to_string();
    let steps = each.get("steps")?.as_array();
    let read: Vec<Step> = steps.iter().filter_map(Step::read).take(MOST).collect();
    Some((name, read))
}
