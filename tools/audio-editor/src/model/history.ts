import { batch, createSignal } from "solid-js";
import { unwrap } from "solid-js/store";
import { project, setProject, type Tags, type Track } from "./project.ts";

/** One step of the undo history: the tracks, the selection and the metadata tags a change left. */
interface Step {
	/** The command that made the change, such as Delete, which Undo Delete names. */
	name: string;
	/** What the change did, such as Deleted 0.50 seconds at t=0.25. */
	description: string;
	tracks: Track[];
	selection: { start: number; end: number };
	tags: Tags;
}

/** A copy of a track whose clips later changes to the project leave alone. */
function copyOf(track: Track): Track {
	const raw = unwrap(track);
	return { ...raw, clips: raw.clips.map((clip) => ({ ...clip })) };
}

function snapshot(name: string, description: string): Step {
	return {
		name,
		description,
		tracks: project.tracks.map(copyOf),
		selection: { ...project.selection },
		tags: [...project.tags],
	};
}

const [historySteps, setHistorySteps] = createSignal([snapshot("", "Created new project")]);
/** The index of the step the project is at. */
const [historyStep, setHistoryStep] = createSignal(0);

/** Whether changes are being made as one step, so that each records nothing of its own. */
let grouping = false;
const changeListeners: (() => void)[] = [];
/** Lets what listens know that the project, or whether it is saved, has changed. */
const changed = () => {
	for (const listen of changeListeners) listen();
};

/** Records the project as it is now as the step after the current one, dropping the steps that were undone. */
export function pushState(description: string, name: string): void {
	if (grouping) return;
	const kept = historySteps().slice(0, historyStep() + 1);
	setHistorySteps([...kept, snapshot(name, description)]);
	setHistoryStep(kept.length);
	changed();
}

/** Makes the changes `change` makes, however many, as one step of the undo history. */
export function inOneStep(description: string, name: string, change: () => void): void {
	grouping = true;
	try {
		change();
	} finally {
		grouping = false;
	}
	pushState(description, name);
}

/** Puts the project back to the step at `index`, undoing or redoing the steps between; each track keeps its height. */
export function goToStep(index: number): void {
	const step = historySteps()[index];
	if (step === undefined) return;
	const shown = new Map(
		project.tracks.map(({ id, height, collapsed }) => [id, { height, collapsed }]),
	);
	batch(() => {
		setProject(
			"tracks",
			step.tracks.map((track) => ({ ...copyOf(track), ...shown.get(track.id) })),
		);
		setProject("selection", { ...step.selection });
		setProject("tags", [...step.tags]);
		setHistoryStep(index);
	});
	changed();
}

/** Starts the history again, with the project as it is now as its only step. */
export function resetHistory(description: string): void {
	batch(() => {
		setHistorySteps([snapshot("", description)]);
		setHistoryStep(0);
	});
}

/** The open project, as `setAside` keeps it while another project is worked on in its place. */
export interface ProjectAside {
	/** The tracks, selection and tags as they were. */
	step: Step;
	name: string;
	view: { start: number; end: number; width: number; height: number };
	focus: number;
	/** The history, the step the project was at and the one its file holds. */
	steps: Step[];
	at: number;
	saved: Step | undefined;
}

/** The open project and its history, to put back with `putBack` once work on other files is done. */
export function setAside(): ProjectAside {
	return {
		step: snapshot("", ""),
		name: project.name,
		view: { ...project.view },
		focus: project.focus,
		steps: historySteps(),
		at: historyStep(),
		saved: savedStep(),
	};
}

/** Puts back the project and the history `setAside` kept, as they were. */
export function putBack(aside: ProjectAside): void {
	batch(() => {
		setProject({ name: aside.name, view: { ...aside.view }, focus: aside.focus });
		setProject("tracks", aside.step.tracks.map(copyOf));
		setProject("selection", { ...aside.step.selection });
		setProject("tags", [...aside.step.tags]);
		setHistorySteps(aside.steps);
		setHistoryStep(aside.at);
		setSavedStep(aside.saved);
	});
	changed();
}

/** The step the project is at. */
const currentStep = () => historySteps()[historyStep()];
/** The step the project file holds; at any other step the project has unsaved changes. */
const [savedStep, setSavedStep] = createSignal(currentStep());

/** Has `listen` run after every change to the project or its saved state, such as an edit, undo or save. */
export function onHistoryChange(listen: () => void): void {
	changeListeners.push(listen);
}
/** Counts the project as saved as it is now. */
export function markSaved(): void {
	setSavedStep(currentStep());
	changed();
}
/** True while there are changes since the project was last saved. */
export const isModified = () => currentStep() !== savedStep();

export { historyStep, historySteps };
