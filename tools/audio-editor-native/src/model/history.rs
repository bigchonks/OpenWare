//! The undo history: the tracks as each change to the project left them, which undo and redo go
//! back to.

use crate::model::project::{Project, Track};

/// A change to the project, and the tracks as it left them.
#[derive(Clone, Debug, PartialEq)]
pub struct Step {
    /// What the Undo and Redo items name it, such as Delete in Undo Delete.
    pub name: String,
    /// What the History dialog lists it as, such as Deleted 0.50 seconds at t=0.25.
    pub description: String,
    tracks: Vec<Track>,
}

/// Every step, oldest first, and the index of the step the project is at.
#[derive(Clone, Debug, PartialEq)]
pub struct History {
    pub steps: Vec<Step>,
    pub current: usize,
}

impl Default for History {
    /// The history of a new project: one step, Created new project.
    fn default() -> Self {
        let created = Step {
            name: "New".to_string(),
            description: "Created new project".to_string(),
            tracks: Vec::new(),
        };
        History {
            steps: vec![created],
            current: 0,
        }
    }
}

impl History {
    /// The history of a project as it opens from its file: one step, Created new project, which
    /// holds the tracks it opens with.
    pub fn starting_with(tracks: &[Track]) -> History {
        let mut history = History::default();
        history.steps[0].tracks = tracks.to_vec();
        history
    }

    /// The step Undo undoes, while there is one.
    pub fn undoes(&self) -> Option<&Step> {
        self.steps.get(self.current).filter(|_| self.current > 0)
    }

    /// The step Redo redoes, while there is one.
    pub fn redoes(&self) -> Option<&Step> {
        self.steps.get(self.current + 1)
    }
}

impl Project {
    /// Makes the change just made the next step of the history, called `name` and listed as
    /// `description`; the steps undone before it are dropped.
    pub fn push_step(&mut self, name: &str, description: String) {
        let history = &mut self.history;
        history.steps.truncate(history.current + 1);
        history.steps.push(Step {
            name: name.to_string(),
            description,
            tracks: self.tracks.clone(),
        });
        history.current = history.steps.len() - 1;
        self.modified = true;
    }

    /// Makes the change just made a step as push_step does, unless it repeats the step just made,
    /// by name and description, as moving a slider further does: then it joins that step.
    pub fn join_step(&mut self, name: &str, description: String) {
        let history = &mut self.history;
        let at_end = history.current > 0 && history.current + 1 == history.steps.len();
        let last = history
            .steps
            .last_mut()
            .filter(|step| at_end && step.name == name);
        match last.filter(|step| step.description == description) {
            Some(step) => (step.tracks, self.modified) = (self.tracks.clone(), true),
            None => self.push_step(name, description),
        }
    }

    /// Makes the steps made since the history was at step `since` one step, called `name` and
    /// listed as `description`, as the steps of a macro are; nothing when none was made.
    pub fn join_steps_since(&mut self, since: usize, name: &str, description: String) {
        let history = &mut self.history;
        if history.current <= since || history.current >= history.steps.len() {
            return;
        }
        history.steps.truncate(since + 1);
        history.current = since;
        self.push_step(name, description);
    }

    /// Puts the tracks back as the step at `index` left them, keeping which are selected, their
    /// heights and whether they are collapsed, as these are not steps; false without that step.
    pub fn go_to_step(&mut self, index: usize) -> bool {
        let Some(step) = self.history.steps.get(index) else {
            return false;
        };
        let mut tracks = step.tracks.clone();
        for (track, now) in tracks.iter_mut().zip(&self.tracks) {
            (track.selected, track.height, track.collapsed) =
                (now.selected, now.height, now.collapsed);
            (track.view, track.spectrogram) = (now.view, now.spectrogram.clone());
        }
        (self.tracks, self.history.current) = (tracks, index);
        self.modified = true;
        true
    }
}
