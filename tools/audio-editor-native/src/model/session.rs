//! The session every command runs through, in the headless binary and in the interface.

use crate::model::devices::{Devices, RunDevices};
use crate::model::effect::{self, Effect};
use crate::model::macros::Macros;
use crate::model::shortcuts::{Binding, Shortcuts};
use crate::model::{project::Project, recovery, state::state, updates::Updates};
use crate::shared::json::Json;
use openware_native::task::{self, Step, Task};

/// What a command does to the project with its arguments: it resolves with its result, or rejects
/// with the problem the interface shows and leaves the project as it was.
pub type Run = fn(&mut Project, &Json) -> Result<Json, String>;

/// What makes the audio file a save would write with these options, with its name, for a command
/// that keeps the file itself, such as a macro.
pub type Make = fn(&Project, &Json) -> Result<(String, Vec<u8>), String>;

/// Records the id of a command that runs.
pub type Log = Box<dyn Fn(&str)>;

/// What a command of Software Update does to the update state, as Run does to the project. It may
/// wait on the network, so the interface runs it as a task.
pub type RunUpdates = fn(&mut Updates, &Json) -> Result<Json, String>;

/// What a command does to the project with the effect its `effect` argument names, such as
/// effect.settings.
pub type RunEffect = fn(&mut Project, &'static Effect, &Json) -> Result<Json, String>;

/// What a command does to the keyboard shortcuts, as the Shortcuts page of Preferences changes them.
pub type RunShortcuts = fn(&mut Shortcuts, &Json) -> Result<Json, String>;

/// What a command does with the whole session, such as a macro that runs other commands.
pub type RunSession = fn(&mut Session, &Json) -> Result<Json, String>;

/// What a command acts on.
#[derive(Clone, Copy)]
pub enum Acts {
    OnProject(Run),
    /// Saves to a file, or makes the same file for another command to keep.
    Saves(Run, Make),
    OnUpdates(RunUpdates),
    /// Applies the effect to the selected audio, as its dialog's Apply does.
    Applies(&'static Effect),
    OnEffect(RunEffect),
    /// Changes Audio Setup's devices, as their menus do.
    OnDevices(RunDevices),
    /// Changes the keyboard shortcuts, as the Shortcuts page of Preferences does.
    OnShortcuts(RunShortcuts),
    /// Runs other commands of the session, as a macro does.
    OnSession(RunSession),
}

/// A command a control asks the session to run, by its id, with its arguments.
pub type Request = (&'static str, Json);

/// A command of the spec, such as file.import-audio.
#[derive(Clone, Copy)]
pub struct Command {
    pub id: &'static str,
    pub run: Acts,
}

impl Command {
    pub const fn new(id: &'static str, run: Run) -> Command {
        let run = Acts::OnProject(run);
        Command { id, run }
    }

    /// The command that saves to a file, with what makes the file alone.
    pub const fn saves(id: &'static str, run: Run, make: Make) -> Command {
        let run = Acts::Saves(run, make);
        Command { id, run }
    }

    /// A command of Software Update.
    pub const fn updates(id: &'static str, run: RunUpdates) -> Command {
        let run = Acts::OnUpdates(run);
        Command { id, run }
    }

    /// The command that applies `effect`.
    pub const fn applies(effect: &'static Effect) -> Command {
        let (id, run) = (effect.command, Acts::Applies(effect));
        Command { id, run }
    }

    /// A command that runs other commands of the session.
    pub const fn on_session(id: &'static str, run: RunSession) -> Command {
        let run = Acts::OnSession(run);
        Command { id, run }
    }

    /// A command that changes the keyboard shortcuts.
    pub const fn shortcuts(id: &'static str, run: RunShortcuts) -> Command {
        let run = Acts::OnShortcuts(run);
        Command { id, run }
    }

    /// A command about the effect its `effect` argument names.
    pub const fn on_effect(id: &'static str, run: RunEffect) -> Command {
        let run = Acts::OnEffect(run);
        Command { id, run }
    }
}

/// A command of Software Update running as a task, on a copy of the update state that
/// replaces the session's when it is done.
struct Job {
    id: &'static str,
    task: Task<(Updates, Result<Json, String>)>,
}

pub struct Session {
    pub project: Project,
    pub updates: Updates,
    /// Audio Setup's devices: the test machine's until the interface reads the system's.
    pub devices: Devices,
    /// The keyboard shortcuts: none until the interface's menus give the factory set.
    pub shortcuts: Shortcuts,
    /// The macros the Macro Manager lists.
    pub macros: Macros,
    commands: Vec<Command>,
    /// The command of Software Update the interface is running as a task.
    job: Option<Job>,
    /// What records each command run, for the owner's interface check.
    log: Option<Log>,
}

impl Session {
    /// A session of an empty project, recording each command run with `log` when it is given.
    pub fn new(commands: Vec<Command>, log: Option<Log>) -> Session {
        let (mut project, updates) = (Project::default(), Updates::kept());
        project.recovering = recovery::offered();
        Session {
            project,
            updates,
            devices: Devices::test(),
            shortcuts: Shortcuts::default(),
            macros: Macros::kept(),
            commands,
            job: None,
            log,
        }
    }

    /// The session with the keyboard shortcuts of the factory set `factory`, and the changes an
    /// earlier session kept.
    pub fn with_shortcuts(mut self, factory: Vec<Binding>) -> Session {
        self.shortcuts = Shortcuts::kept(factory);
        self
    }

    /// The ids of the commands this build implements.
    pub fn commands(&self) -> Vec<&'static str> {
        self.commands.iter().map(|command| command.id).collect()
    }

    pub fn implements(&self, id: &str) -> bool {
        self.find(id).is_some()
    }

    fn find(&self, id: &str) -> Option<Command> {
        self.commands.iter().copied().find(|known| known.id == id)
    }

    /// The effects this build implements, in the order of their commands.
    pub fn effects(&self) -> Vec<&'static Effect> {
        let applies = |command: &Command| match command.run {
            Acts::Applies(effect) => Some(effect),
            _ => None,
        };
        self.commands.iter().filter_map(applies).collect()
    }

    /// Runs a command. Its problem, if it meets one, is the project's until the next command.
    /// Tracks added, removed, collapsed or expanded are fitted to the track area while Auto-fit
    /// track height is on.
    pub fn run(&mut self, id: &str, args: &Json) -> Result<Json, String> {
        self.project.problem = None;
        let unknown = || format!("{id} is not a command of this build.");
        let command = self.find(id).ok_or_else(unknown)?;
        self.record(id);
        let (before, layout) = (recovery::mark(&self.project), self.project.track_layout());
        let result = self.carry_out(command, args);
        if let Err(problem) = &result {
            self.project.problem = Some(problem.clone());
        }
        if self.project.track_layout() != layout {
            self.project.auto_fit();
        }
        recovery::autosave(&self.project, before);
        result
    }

    /// Runs a command as a step of another, such as a macro: it is not recorded, and the work is
    /// kept for recovery once the command that runs it ends.
    pub fn run_step(&mut self, id: &str, args: &Json) -> Result<Json, String> {
        let unknown = || format!("{id} is not a command of this build.");
        let command = self.find(id).ok_or_else(unknown)?;
        self.carry_out(command, args)
    }

    /// The audio file the save command would write with `options`, with its name.
    pub fn export(&self, options: &Json) -> Result<(String, Vec<u8>), String> {
        let make = self.commands.iter().find_map(|command| match command.run {
            Acts::Saves(_, make) => Some(make),
            _ => None,
        });
        make.ok_or("This build saves no files.")?(&self.project, options)
    }

    /// Does what `command` does with `args` to the part of the session it acts on.
    fn carry_out(&mut self, command: Command, args: &Json) -> Result<Json, String> {
        match command.run {
            Acts::OnProject(run) | Acts::Saves(run, _) => run(&mut self.project, args),
            Acts::OnUpdates(run) => run(&mut self.updates, args),
            Acts::Applies(effect) => effect::apply(&mut self.project, effect, args),
            Acts::OnEffect(run) => effect::named(self.effects(), args)
                .and_then(|effect| run(&mut self.project, effect, args)),
            Acts::OnDevices(run) => run(&mut self.devices, &mut self.project, args),
            Acts::OnShortcuts(run) => run(&mut self.shortcuts, args),
            Acts::OnSession(run) => run(self, args),
        }
    }

    /// Runs a command as the interface does: a command of Software Update as a task, one at a
    /// time, so that the window keeps drawing while it waits on the network; any other at
    /// once. `finish` takes up the task's result.
    pub fn start(&mut self, id: &'static str, args: &Json) {
        let Some(Acts::OnUpdates(run)) = self.find(id).map(|command| command.run) else {
            let _ = self.run(id, args);
            return;
        };
        if self.job.is_some() {
            return;
        }
        self.record(id);
        let (mut updates, args) = (self.updates.clone(), args.clone());
        let task = task::start(move || {
            let result = run(&mut updates, &args);
            Step::Done((updates.clone(), result))
        });
        self.job = Some(Job { id, task });
    }

    /// The command of Software Update running as a task, if one is.
    pub fn busy(&self) -> Option<&'static str> {
        self.job.as_ref().map(|job| job.id)
    }

    /// Takes up the task's result once its command is done: the update state it leaves, and the
    /// command and its result.
    pub fn finish(&mut self) -> Option<(&'static str, Result<Json, String>)> {
        let job = self.job.as_mut()?;
        let id = job.id;
        let result = match job.task.poll() {
            Some((updates, result)) => {
                self.updates = updates;
                result
            }
            None if job.task.running() => return None,
            None => Err("The update stopped unexpectedly.".to_string()),
        };
        self.job = None;
        Some((id, result))
    }

    /// The tool's state as plain data.
    pub fn state(&self) -> Json {
        state(self, self.busy())
    }

    fn record(&self, id: &str) {
        if let Some(log) = &self.log {
            log(id);
        }
    }
}
