import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { type Args, type Command, interfaceSession, runCommand } from "../../model/command.ts";
import { chooseFiles } from "../../model/files.ts";
import { isModified, markSaved, resetHistory } from "../../model/history.ts";
import {
	addLabelTrack,
	addTrack,
	project,
	reportProblem,
	setProject,
	tagsOfNewProject,
} from "../../model/project.ts";
import { addSaveFormat, addStatePart, onSessionStart } from "../../model/session-parts.ts";
import { setTransport, transport } from "../../model/transport.ts";
import { packProject, type SavedProject } from "./logic/pack-project.ts";
import { unpackProject } from "./logic/unpack-project.ts";

const EXTENSION = ".audioproj";

/** A prompt for a name, such as Save Project As asking for the project's new name. */
interface NamePrompt {
	title: string;
	value: string;
	done: (name: string) => void;
}

export type Answer = "Yes" | "No" | "Cancel";

/** The action waiting for an answer in the Save changes? dialog, which is open while there is one. */
const [pending, setPending] = createSignal<(() => void) | undefined>();
const [prompt, setPrompt] = createSignal<NamePrompt | undefined>();

/** The project's name: the one it was saved or opened under, else its first track's. */
export const nameOfProject = () => project.name || project.tracks[0]?.name || "Untitled";
/** True while there are changes since the project was last saved. */
const modified = isModified;
addStatePart(() => ({ modified: modified() }), "project");
const notPlaying = () => transport.state !== "Playing";

/** Replaces the project with `tracks` and `tags`, under a new history whose only step counts as saved. */
function replaceProject(name: string, description: string, saved?: SavedProject): void {
	const { tracks = [], tags = tagsOfNewProject() } = saved ?? {};
	setProject({ name, tracks: [], selection: { start: 0, end: 0 }, problem: "" });
	setProject("tags", [...tags]);
	setTransport({ looping: false, loop: null });
	for (const { labels, ...track } of tracks) {
		if (labels) addLabelTrack(track.name, labels);
		else addTrack(track.name, track.sampleRate, track.channels, track.clips);
	}
	resetHistory(description);
	markSaved();
}

/** Starts an empty project, as each session does. */
const newProject = () => replaceProject("", "Created new project");
onSessionStart(newProject);

/** The project as one file, named `name` or after the project; it then goes by that name, with no unsaved changes. */
function saveProject(name = nameOfProject()): HeadlessFile {
	const bare = name.endsWith(EXTENSION) ? name.slice(0, -EXTENSION.length) : name;
	const bytes = packProject(project);
	setProject("name", bare);
	markSaved();
	return { name: `${bare}${EXTENSION}`, bytes };
}
/** The project as one file named `name`, leaving the project as it is, as Backup Project saves it. */
const projectCopy = (name: string): HeadlessFile => ({
	name: `${name}${EXTENSION}`,
	bytes: packProject(project),
});
// With backup, a copy that leaves the project as it is, such as the work kept to recover.
addSaveFormat("project", ({ name, backup }) =>
	backup === true ? projectCopy(nameOfProject()) : saveProject(name as string | undefined),
);

/** Opens a project file in place of the project, or throws why it cannot, leaving the project as it was. */
function openProjectFile(file: HeadlessFile): void {
	let saved: SavedProject;
	try {
		saved = unpackProject(file.bytes);
	} catch {
		throw new Error(`${file.name} is not a readable project file.`);
	}
	replaceProject(file.name.slice(0, -EXTENSION.length), `Opened ${file.name}`, saved);
}

/** Opens a project file, or audio files as a new project with a track for each, which `importFiles` adds. */
export async function openFiles(
	files: readonly HeadlessFile[],
	importFiles: (files: readonly HeadlessFile[]) => Promise<void>,
): Promise<void> {
	const [first] = files;
	if (first?.name.endsWith(EXTENSION)) return openProjectFile(first);
	newProject();
	await importFiles(files);
}

/**
 * Runs `action` once unsaved changes are dealt with: at once without any, or when `unsaved` says to
 * discard them; nothing when it says cancel. Without an answer it asks Save changes?, rejecting with
 * the question, and No in the dialog runs `command` again to discard them.
 */
function afterAsking(command: Command, unsaved: unknown, action: () => void): void {
	if (!modified() || unsaved === "discard") {
		action();
		return;
	}
	if (unsaved === "cancel") return;
	setPending(() => () => runCommand(command, { unsaved: "discard" }));
	throw new Error(`Save changes to ${nameOfProject()}?`);
}

const newCommand: Command = {
	id: "file.new",
	name: "New",
	keys: "Ctrl+N",
	enabled: notPlaying,
	run: ({ unsaved }: Args) => afterAsking(newCommand, unsaved, newProject),
};
const closeCommand: Command = {
	id: "file.close",
	name: "Close Project",
	keys: "Ctrl+W",
	enabled: notPlaying,
	run: ({ unsaved }: Args) => afterAsking(closeCommand, unsaved, newProject),
};

export const commands: Command[] = [newCommand, closeCommand];

/** Saves the project through the session under `name`, and writes the file; true once it is written. */
async function saveToFile(openware: Openware, name?: string): Promise<boolean> {
	try {
		const file = await interfaceSession().save({ format: "project", name });
		await openware.files.save({ name: file.name, data: file.bytes, type: "application/zip" });
		return true;
	} catch {
		reportProblem(`${name ?? nameOfProject()}${EXTENSION} could not be saved.`);
		return false;
	}
}

/** Answers Save changes?: Yes saves and goes on, No goes on without saving, Cancel keeps the project. */
export async function answer(openware: Openware, choice: Answer): Promise<void> {
	const action = pending();
	setPending(undefined);
	if (action === undefined || choice === "Cancel") return;
	if (choice === "No" || (await saveToFile(openware))) action();
}

/** Runs `opening`, which opens another project, once Save changes? is answered when there are unsaved changes. */
export function openAfterAsking(opening: () => void): void {
	if (modified()) setPending(() => opening);
	else opening();
}
/** Opens the chosen file through the session, first asking Save changes? when there are unsaved changes. */
function chooseToOpen(): void {
	chooseFiles(`${EXTENSION},audio/*`, ([file]) => {
		if (file !== undefined) openAfterAsking(() => void interfaceSession().open([file]));
	});
}

/** A copy of the project saved under `name`, leaving the project as it is. */
function backUp(openware: Openware, name: string): void {
	const file = projectCopy(name);
	void openware.files.save({ name: file.name, data: file.bytes, type: "application/zip" });
}

/** The File menu's project commands. */
export function projectCommands(openware: Openware): Command[] {
	const ask = (title: string, value: string, done: (name: string) => void) =>
		setPrompt({ title, value, done });
	return [
		newCommand,
		{ name: "Open", keys: "Ctrl+O", enabled: notPlaying, run: chooseToOpen },
		closeCommand,
		{ name: "Save Project", keys: "Ctrl+S", run: () => void saveToFile(openware) },
		{
			name: "Save Project As",
			run: () => ask("Save Project As", nameOfProject(), (name) => void saveToFile(openware, name)),
		},
		{
			name: "Backup Project",
			run: () =>
				ask("Backup Project", `${nameOfProject()} backup`, (name) => backUp(openware, name)),
		},
	];
}

export { pending, prompt, setPending, setPrompt };
