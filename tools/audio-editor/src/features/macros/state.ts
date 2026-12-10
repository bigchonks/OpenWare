import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { zipSync } from "fflate";
import { createSignal } from "solid-js";
import {
	type Args,
	type Command,
	command,
	interfaceSession,
	type Submenu,
} from "../../model/command.ts";
import { setNotice } from "../../model/effect.ts";
import { chooseFiles } from "../../model/files.ts";
import { goToStep, historyStep, inOneStep, putBack, setAside } from "../../model/history.ts";
import { preferences, setPreferences } from "../../model/preferences.ts";
import { project, reportProblem, setProject } from "../../model/project.ts";
import {
	addSaveFormat,
	addStatePart,
	keep,
	keptValue,
	onSessionStart,
	openInSession,
	runInSession,
} from "../../model/session-parts.ts";
import { setTransport, transport } from "../../model/transport.ts";
import { fileType } from "../../shared/file-type.ts";
import { macroText } from "./logic/macro-text.ts";
import { parseMacroText } from "./logic/parse-macro-text.ts";

/** One step of a macro: the id of the command it runs and the args it runs it with. */
export interface MacroStep {
	command: string;
	args: Args;
}
/** A macro: its name and its steps in order. */
interface Macro {
	name: string;
	steps: readonly MacroStep[];
}
/** What the session's save gives: a file, or one on its way. */
type Saver = (options: Args) => HeadlessFile | Promise<HeadlessFile>;

/** The id a step uses for Export Audio, as the session's save is named. */
const EXPORT_STEP = "save";
/** How many steps a macro holds, characters its name has and files one run takes, at most. */
const MOST_STEPS = 1000;
const LONGEST_NAME = 100;
const MOST_FILES = 100;

/** Fade Ends: fades the first second of the project in and its last second out. */
const FADE_ENDS: MacroStep[] = [
	{ command: "select.all", args: {} },
	{ command: "select.time", args: { start: 0, end: 1 } },
	{ command: "effect.fade-in", args: {} },
	{ command: "cursor.project-end", args: {} },
	{ command: "cursor.seek-back", args: {} },
	{ command: "select.to-project-end", args: {} },
	{ command: "effect.fade-out", args: {} },
];
/** MP3 Conversion: normalizes the peak to -1 dB and exports as MP3. */
const MP3_CONVERSION: MacroStep[] = [
	{ command: "effect.normalize", args: { removeDcOffset: true, peakAmplitude: -1 } },
	{ command: EXPORT_STEP, args: { format: "mp3" } },
];
/** The macros that come with the tool, which Restore puts back as they came. */
const BUILT_IN: readonly Macro[] = [
	{ name: "Fade Ends", steps: FADE_ENDS },
	{ name: "MP3 Conversion", steps: MP3_CONVERSION },
];
/** The ids of the macro commands, which no step runs, so that no macro runs itself. */
const MACRO_COMMANDS = ["tools.apply-macro", "macro.save", "macro.files"];

const [macros, setMacros] = createSignal<readonly Macro[]>(BUILT_IN);
/** The files the last run on files wrote, which the save format macro-files zips. */
const [filesWritten, setFilesWritten] = createSignal<HeadlessFile[]>();
/** Which window is open: the Macro Manager, the Macros Palette, or neither. */
const [macroWindow, setMacroWindow] = createSignal<"Macro Manager" | "Macros Palette">();
/** The files export steps wrote while a macro ran on the project, for the interface to save. */
let projectFiles: HeadlessFile[] = [];
let allCommands: () => readonly Command[] = () => [];
let save: Saver = () => {
	throw new Error("Export Audio is not connected.");
};

/** Makes `list` the macros, kept between sessions. */
function keepMacros(list: readonly Macro[]): void {
	setMacros(list);
	keep("macros", list);
}
/** Whether a kept value is a list of macros, each a name and steps. */
const isMacroList = (value: unknown): value is Macro[] =>
	Array.isArray(value) &&
	value.every((each) => typeof each?.name === "string" && Array.isArray(each?.steps));
// Starts with the macros kept from the last session, else the ones that come with the tool.
onSessionStart(() => {
	const kept = keptValue("macros");
	setMacros(isMacroList(kept) ? kept : BUILT_IN);
});
addStatePart(() => ({ macros: macros().map((macro) => macro.name) }));
addSaveFormat("macro-files", () => {
	const files = filesWritten();
	if (files === undefined) throw new Error("No macro has run on files yet.");
	const entries = Object.fromEntries(files.map((file) => [file.name, file.bytes]));
	return { name: "macro-output.zip", bytes: zipSync(entries) };
});

/** Every command a step can run, by id, with its name: Export Audio and the session's commands but the macros' own. */
export function stepCommands(): Map<string, string> {
	const named = new Map([[EXPORT_STEP, "Export Audio"]]);
	for (const { id, name } of allCommands()) {
		if (id !== undefined && !named.has(id) && !MACRO_COMMANDS.includes(id)) named.set(id, name);
	}
	return named;
}
/** The name of the command a step runs, or its id when this build has no such command. */
export const commandName = (id: string) => stepCommands().get(id) ?? id;

/** The macro at `index` in the list; throws when there is none. */
function macroAt(index: unknown): Macro {
	const macro = Number.isInteger(index) ? macros()[index as number] : undefined;
	if (macro === undefined) throw new Error("macro takes the index of a macro in the list.");
	return macro;
}
/** A macro's name as given, trimmed; throws when it is empty or too long. */
function macroName(name: unknown): string {
	const trimmed = typeof name === "string" ? name.trim() : "";
	if (trimmed === "") throw new Error("A macro needs a name.");
	if (trimmed.length > LONGEST_NAME)
		throw new Error(`A macro's name has at most ${LONGEST_NAME} characters.`);
	return trimmed;
}
/** Step `index` as given: a command of this build and its args as plain data; throws otherwise. */
function stepFrom(step: unknown, index: number): MacroStep {
	const { command: id, args = {} } = (step ?? {}) as { command?: unknown; args?: unknown };
	if (typeof id !== "string" || !stepCommands().has(id))
		throw new Error(`Step ${index + 1} names no command a macro can run.`);
	if (typeof args !== "object" || args === null || Array.isArray(args))
		throw new Error(`Step ${index + 1} needs its args as an object.`);
	return { command: id, args: JSON.parse(JSON.stringify(args)) };
}
/** The steps as given; throws when they are not a list of steps. */
function stepsFrom(steps: unknown): MacroStep[] {
	if (!Array.isArray(steps)) throw new Error("steps takes a list of steps.");
	if (steps.length > MOST_STEPS) throw new Error(`A macro holds at most ${MOST_STEPS} steps.`);
	return steps.map(stepFrom);
}
/** The files as given, each with its name and bytes; throws when there are none or too many. */
function filesFrom(files: unknown): HeadlessFile[] {
	if (!Array.isArray(files) || files.length === 0) throw new Error("Choose the files to run on.");
	if (files.length > MOST_FILES) throw new Error(`A macro runs on at most ${MOST_FILES} files.`);
	return files.map((file) => {
		const { name, bytes } = (file ?? {}) as Partial<HeadlessFile>;
		if (typeof name !== "string" || !(bytes instanceof Uint8Array))
			throw new Error("Each file needs its name and bytes.");
		return { name, bytes };
	});
}

/** `list` with `macro` added at its end, or in place of the macro of the same name. */
function withMacro(list: readonly Macro[], macro: Macro): readonly Macro[] {
	const at = list.findIndex((each) => each.name === macro.name);
	return at < 0 ? [...list, macro] : list.map((each, i) => (i === at ? macro : each));
}
/** Saves a macro of this name with these steps, in place of the steps of one already so named. */
function saveMacro({ name, steps }: Args): void {
	keepMacros(withMacro(macros(), { name: macroName(name), steps: stepsFrom(steps) }));
}

/** Runs one step: Export Audio through the session's save, any other command by its id. Gives the file an export writes, and waits for a command that takes time. */
function runStep(step: MacroStep): Promise<HeadlessFile | undefined> | undefined {
	if (step.command === EXPORT_STEP) return Promise.resolve(save(step.args));
	const result = runInSession(step.command, step.args);
	return result instanceof Promise ? result.then(() => undefined) : undefined;
}
/** Runs the macro's steps in order, each that needs audio selected acting on all of it when none is; names the step that fails. */
function runSteps(macro: Macro): (Promise<HeadlessFile | undefined> | undefined)[] {
	const selectingAll = preferences.selectAllAudioIfSelectionRequired;
	setPreferences({ selectAllAudioIfSelectionRequired: true });
	try {
		return macro.steps.map((step, index) => {
			try {
				return runStep(step);
			} catch (error) {
				const why = error instanceof Error ? error.message : String(error);
				throw new Error(`${macro.name}, step ${index + 1} (${commandName(step.command)}): ${why}`);
			}
		});
	} finally {
		setPreferences({ selectAllAudioIfSelectionRequired: selectingAll });
	}
}
/** The files the export steps wrote, once each is written. */
async function written(runs: ReturnType<typeof runSteps>): Promise<HeadlessFile[]> {
	const files = await Promise.all(runs);
	return files.filter((file) => file !== undefined);
}

/** Runs a macro on the project as one undo step; a step that fails puts the project back as it was. */
async function applyMacro({ macro }: Args): Promise<void> {
	const chosen = macroAt(macro);
	const selection = { ...project.selection };
	let runs: ReturnType<typeof runSteps> = [];
	try {
		inOneStep(`Applied macro: ${chosen.name}`, chosen.name, () => {
			runs = runSteps(chosen);
		});
	} catch (error) {
		goToStep(historyStep());
		setProject("selection", selection);
		throw error;
	}
	projectFiles = await written(runs);
}

/** Opens `file` as a project of its own and runs the macro on it, giving the files its export steps wrote. */
async function runOnFile(macro: Macro, file: HeadlessFile): Promise<HeadlessFile[]> {
	await openInSession([file]);
	return written(runSteps(macro));
}
/** `files` named so that no two share a name, a copy's number added before the extension. */
function uniquelyNamed(files: HeadlessFile[]): HeadlessFile[] {
	const taken = new Set<string>();
	return files.map((file) => {
		const dot = file.name.lastIndexOf(".");
		const stem = dot > 0 ? file.name.slice(0, dot) : file.name;
		const extension = dot > 0 ? file.name.slice(dot) : "";
		let name = file.name;
		for (let copy = 2; taken.has(name.toLowerCase()); copy += 1)
			name = `${stem} (${copy})${extension}`;
		taken.add(name.toLowerCase());
		return { ...file, name };
	});
}
/** Runs a macro on each file in place of the project, which is put back as it was; keeps the files written for macro-files. */
async function runOnFiles({ macro, files }: Args): Promise<void> {
	const chosen = macroAt(macro);
	const inputs = filesFrom(files);
	const aside = setAside();
	const looping = { looping: transport.looping, loop: transport.loop && { ...transport.loop } };
	const outputs: HeadlessFile[] = [];
	try {
		for (const file of inputs) outputs.push(...(await runOnFile(chosen, file)));
	} finally {
		putBack(aside);
		setTransport(looping);
	}
	setFilesWritten(uniquelyNamed(outputs));
}

const notPlaying = () => transport.state !== "Playing";
/** The macro commands, running steps by id through the session, Export Audio through `exportAudio` and listing the commands of `all`. */
export function macroCommands(all: () => readonly Command[], exportAudio: Saver): Command[] {
	allCommands = all;
	save = exportAudio;
	return [
		{
			...command("tools.apply-macro", "Apply Macro", undefined, applyMacro),
			enabled: notPlaying,
		},
		command("macro.save", "Save Macro", undefined, saveMacro),
		{
			...command("macro.files", "Apply Macro to Files", undefined, runOnFiles),
			enabled: notPlaying,
		},
	];
}

/** Downloads each file through Openware, as Export Audio does. */
function download(openware: Openware, files: readonly HeadlessFile[]): void {
	for (const file of files)
		void openware.files.save({ name: file.name, data: file.bytes, type: fileType(file.name) });
}
const ignore = () => undefined;
/** Runs the macro at `index` on the project through the session, then downloads the files its export steps wrote. */
export function applyToProject(openware: Openware, index: number): void {
	const done = () => {
		download(openware, projectFiles);
		projectFiles = [];
	};
	interfaceSession().run("tools.apply-macro", { macro: index }).then(done, ignore);
}
/** Downloads the files the last run on files wrote, in one ZIP named after `macro`, or says that it wrote none. */
async function downloadWritten(openware: Openware, macro: string): Promise<void> {
	if (filesWritten()?.length === 0) {
		const text = `${macro} exported no files. Add an Export Audio step to it to save each file it changes.`;
		setNotice({ title: "Apply Macro to Files", text });
		return;
	}
	const zip = await interfaceSession().save({ format: "macro-files" });
	download(openware, [{ ...zip, name: `${macro}.zip` }]);
}
/** Runs the macro at `index` on the files chosen through the session, then downloads the files written. */
export function applyToFiles(openware: Openware, index: number): void {
	const macro = macros()[index]?.name ?? "macro";
	chooseFiles("audio/*,.audioproj", (files) => {
		if (files.length === 0) return;
		interfaceSession()
			.run("macro.files", { macro: index, files })
			.then(() => downloadWritten(openware, macro))
			.catch(ignore);
	});
}

/** Whether the macro at `index` came with the tool. */
export const isBuiltIn = (index: number) =>
	BUILT_IN.some((macro) => macro.name === macros()[index]?.name);
/** Changes the macros as `change` gives them, keeping the list; shows a problem as an alert. */
function changeMacros(change: (list: readonly Macro[]) => readonly Macro[]): void {
	try {
		keepMacros(change(macros()));
	} catch (error) {
		reportProblem(error instanceof Error ? error.message : String(error));
	}
}
/** Removes the macro at `index`. */
export const removeMacro = (index: number) =>
	changeMacros((list) => list.filter((_, i) => i !== index));
/** Renames the macro at `index` to `name`, which no other macro may have. */
export function renameMacro(index: number, name: string): void {
	changeMacros((list) => {
		const renamed = macroName(name);
		if (list.some((macro, i) => i !== index && macro.name === renamed))
			throw new Error(`There is already a macro named ${renamed}.`);
		return list.map((macro, i) => (i === index ? { ...macro, name: renamed } : macro));
	});
}
/** Puts the steps of the built-in macro at `index` back as they came. */
export function restoreMacro(index: number): void {
	const original = BUILT_IN.find((macro) => macro.name === macros()[index]?.name);
	if (original) changeMacros((list) => list.map((macro, i) => (i === index ? original : macro)));
}
/** Adds the macro a file holds, named after the file, or gives its steps to the macro so named. */
export function importMacro(file: HeadlessFile): void {
	const name = file.name.replace(/\.[^.]*$/, "");
	changeMacros((list) => {
		const steps = parseMacroText(new TextDecoder().decode(file.bytes));
		return withMacro(list, { name: macroName(name), steps: stepsFrom(steps) });
	});
}
/** Downloads the macro at `index` through `openware` as a text file of its steps, named after it. */
export function exportMacro(openware: Openware, index: number): void {
	const macro = macros()[index];
	if (macro === undefined) return;
	const bytes = new TextEncoder().encode(macroText(macro.steps));
	download(openware, [{ name: `${macro.name}.txt`, bytes }]);
}

/** Tools > Macro Manager. */
export const macroManagerItem: Command = {
	name: "Macro Manager",
	run: () => setMacroWindow("Macro Manager"),
};
/** Tools > Apply Macro: Palette, then an item per macro, which runs it on the project, downloading what it exports through `openware`. */
export const applyMacroMenu = (openware: Openware): Submenu => ({
	name: "Apply Macro",
	get items(): Command[] {
		const palette = { name: "Palette", run: () => setMacroWindow("Macros Palette") };
		const items = macros().map((macro, index) => ({
			name: macro.name,
			enabled: notPlaying,
			run: () => applyToProject(openware, index),
		}));
		return [palette, ...items];
	},
});

export { macros, macroWindow, setMacroWindow };
