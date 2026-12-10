//! Effects: the settings each effect's dialog shows and how it changes the selected audio, and the
//! last effect applied, which Repeat Last Effect applies again.

pub use crate::model::field::{Field, Kind, checked, number, set};
pub use crate::model::process::{Effects, Part, Process};
use crate::model::transport::{Sends, State};
use crate::model::{generator, presets, project::Project};
use crate::shared::json::Json;

/// An effect of the Effect menu, such as Amplify.
#[derive(Debug)]
pub struct Effect {
    /// Its name, as its menu item and dialog read.
    pub name: &'static str,
    /// The command that applies it, such as effect.amplify.
    pub command: &'static str,
    /// The submenu of the Effect menu that holds it, such as Volume and Compression.
    pub group: &'static str,
    /// The settings its dialog shows, in order.
    pub fields: &'static [Field],
    /// Sets the values its dialog opens with on the selected audio, after the fields' defaults.
    pub opening: fn(&Project, &mut Json),
    /// Brings the fields that follow the one named into line with it once it is typed.
    pub follow: fn(&Project, &mut Json, &str),
    /// Why Apply is disabled with these settings, or None while it is enabled.
    pub refuses: fn(&Project, &Json) -> Option<String>,
    /// Whether these settings enable the field its arg names, as with Compress to (%).
    pub enables: fn(&Json, &str) -> bool,
    /// Changes the selected audio of a selected track with these settings.
    pub process: Process,
    /// What the dialog shows below the settings, such as the new length, when it shows anything.
    pub note: Option<fn(&Project, &Json) -> String>,
    /// Steps before the settings: what each says, its button and the command it runs, closing.
    pub steps: &'static [(&'static str, &'static str, &'static str)],
    /// Why it cannot apply yet, which Apply shows in an alert in the dialog and the command gives.
    pub unready: fn(&Project) -> Option<String>,
    /// What its command returns instead of changing audio, e.g. Noise Gate's level.
    pub reports: fn(&Project, &Json) -> Option<Json>,
    /// Factory Presets: each preset's name and settings.
    pub factory: fn() -> Vec<(&'static str, Json)>,
}

impl PartialEq for Effect {
    fn eq(&self, other: &Effect) -> bool {
        self.command == other.command
    }
}

impl Effect {
    /// An effect without settings, such as Invert, which its menu item applies at once with no
    /// dialog; `process` changes the selected audio of each selected track.
    pub const fn immediate(
        name: &'static str,
        command: &'static str,
        group: &'static str,
        process: Process,
    ) -> Effect {
        Effect {
            name,
            command,
            group,
            fields: &[],
            opening: |_, _| {},
            follow: |_, _, _| {},
            refuses: |_, _| None,
            enables: |_, _| true,
            process,
            note: None,
            steps: &[],
            unready: |_| None,
            reports: |_, _| None,
            factory: Vec::new,
        }
    }

    /// Ok while audio is selected, or would be once Select all audio if selection required
    /// selects it, or for a generator; else the No audio selected message's text, as the effect
    /// needs some.
    pub fn needs_audio(&self, project: &Project) -> Result<(), String> {
        let selected = project.audio_selected() || project.selects_all_when_required();
        if self.generates() || selected {
            return Ok(());
        }
        let example = "(for example, Ctrl + A to Select All)";
        let name = self.name;
        Err(format!(
            "Select the audio for {name} to use {example} then try again."
        ))
    }

    /// Selects all audio first while the effect needs some and none is selected, as Select all
    /// audio if selection required asks for.
    pub fn select_audio(&self, project: &mut Project) {
        if !self.generates() {
            project.select_all_if_required();
        }
    }

    /// The settings the dialog shows on the selected audio as it opens, then after choosing the
    /// preset `preset`, if any, then after typing `typed`.
    pub fn settings(&self, project: &Project, preset: Option<&str>, typed: &Json) -> Json {
        let mut settings = self.defaults();
        (self.opening)(project, &mut settings);
        let presets = presets::presets(self.command, self.factory);
        let chosen = presets
            .iter()
            .find(|(name, _)| Some(name.as_str()) == preset);
        if let Some((_, values)) = chosen {
            self.type_in(project, &mut settings, values);
        }
        self.type_in(project, &mut settings, typed);
        settings
    }

    /// Each field's value until the selection or a preset sets it.
    pub fn defaults(&self) -> Json {
        Json::object(
            self.fields
                .iter()
                .map(|field| (field.arg, field.default_value())),
        )
    }

    /// Types `typed`'s values into the fields they name, in the fields' order, each kept to its
    /// range and over its old value; fields following one follow it.
    pub fn type_in(&self, project: &Project, settings: &mut Json, typed: &Json) {
        for field in self.fields {
            if let Some(value) = typed.get(field.arg).and_then(|value| field.accepts(value)) {
                set(settings, field.arg, value.over(settings.get(field.arg)));
                (self.follow)(project, settings, field.arg);
            }
        }
    }

    /// Why `args` cannot be typed into the fields they name, if a number among them is outside its
    /// field's range.
    pub fn refusal(&self, args: &Json) -> Option<String> {
        let refused = |field: &Field| field.refusal(args.get(field.arg)?);
        self.fields.iter().find_map(refused)
    }

    /// The settings a preset or Repeat Last Effect keeps: those of the fields that follow none.
    pub fn kept(&self, settings: &Json) -> Json {
        let kept = self.fields.iter().filter(|field| !field.follows);
        let value = |field: &Field| Some((field.arg, settings.get(field.arg)?.clone()));
        Json::object(kept.filter_map(value))
    }
}

/// The one of `effects` whose command or name `args` gives as `effect` or `name`.
pub fn named(effects: Vec<&'static Effect>, args: &Json) -> Result<&'static Effect, String> {
    let id = args.get("effect").or(args.get("name"));
    let id = id.and_then(Json::as_str).unwrap_or_default();
    let unknown = || format!("{id} is not an effect of this build.");
    let mut effects = effects.into_iter();
    effects
        .find(|effect| effect.command == id || effect.name == id)
        .ok_or_else(unknown)
}

/// Applies `effect` to the selected audio of the selected tracks, with the settings its dialog
/// opens with and `args` typed in, as one step of the history, as Apply does; a generator's sound
/// goes where generator::place puts it, on a new track when none is selected. With preview, it
/// plays the selection's start instead. Reports and analyzers resolve with their result. With
/// nothing selected, Select all audio if selection required selects all audio first.
pub fn apply(project: &mut Project, effect: &'static Effect, args: &Json) -> Result<Json, String> {
    effect.refusal(args).map_or(Ok(()), Err)?;
    effect.needs_audio(project)?;
    effect.select_audio(project);
    (effect.unready)(project).map_or(Ok(()), Err)?;
    let settings = effect.settings(project, None, args);
    if args.get("preview") == Some(&Json::Bool(true)) {
        preview(project, effect, &settings);
        return Ok(Json::Null);
    }
    if let Some(reason) = (effect.refuses)(project, &settings) {
        return Err(reason);
    }
    if let Some(report) = (effect.reports)(project, &settings) {
        return Ok(report);
    }
    if let Process::Project(analyze) = effect.process {
        return analyze(project, &settings);
    }
    if effect.generates() {
        generator::make_room(project, effect.name);
    }
    let span = (project.selection.start, project.selection.end);
    let process = effect.process;
    project.selection.end = process.run_all(&mut project.tracks, span, &settings, &project.effects);
    let name = effect.name;
    if effect.generates() {
        project.push_step(name, format!("Generated {name}"));
        return Ok(Json::Null);
    }
    project.push_step(name, format!("Applied effect: {name}"));
    project.effects.last = Some((effect, effect.kept(&settings)));
    Ok(Json::Null)
}

/// Plays what Apply would change from its start, for the Effects preview length of Preferences
/// at most: the selection, or a generator's Duration from the selection's start.
fn preview(project: &mut Project, effect: &Effect, settings: &Json) {
    let (start, end) = (project.selection.start, project.selection.end);
    let duration = number(settings, generator::DURATION.arg);
    let length = if effect.generates() {
        duration
    } else {
        end - start
    };
    let longest = project.preferences.number("effectsPreviewLength");
    let transport = &mut project.transport;
    (transport.state, transport.position) = (State::Playing, start);
    (transport.end, transport.rate) = (start + length.min(longest), 1.0);
    transport.sends = Sends::Every;
}
