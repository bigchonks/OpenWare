import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { savePresentation } from "./features/save/state.ts";
import { commands as selection } from "./features/selection/state.ts";
import { commands as slides } from "./features/slides/state.ts";
import {
	openFile,
	resetNumbering,
	statusText,
	commands as workspace,
} from "./features/workspace/state.ts";
import { type Arguments, type Command, Question } from "./model/command.ts";
import { closePresentation, presentation, setProblem } from "./model/document.ts";
import { type DocumentState, documentState } from "./model/state.ts";
import { t } from "./text.ts";

/** Slides' state as this build answers it. */
export type SlidesSessionState = DocumentState & {
	readonly disabled: readonly string[];
	readonly menus: readonly string[];
};

/** Every command this build implements, by id: each feature's state.ts exports its own. */
const COMMANDS = new Map<string, Command>(
	Object.entries({
		...workspace,
		...selection,
		...slides,
		"dialog.settings": { run: dialogSettings },
	}),
);

/** The values that the dialog of the command `args` names shows, with the settings given typed into it. */
function dialogSettings(args: Arguments): Arguments {
	const { command, settings = {} } = args;
	const dialog = typeof command === "string" ? COMMANDS.get(command)?.dialog : undefined;
	if (dialog === undefined) throw new Error(t("problem.no-dialog"));
	if (typeof settings !== "object" || settings === null || Array.isArray(settings)) {
		throw new Error(t("problem.settings"));
	}
	return dialog({ ...settings });
}

/** The ids of the commands whose controls are disabled now. */
function disabledCommands(): string[] {
	const off = [...COMMANDS].flatMap(([id, command]) => (command.disabled?.() ? [id] : []));
	return presentation() === null ? ["save", ...off] : off;
}

function state(): SlidesSessionState {
	return {
		...documentState(statusText()),
		disabled: disabledCommands(),
		menus: [t("menu.file"), t("menu.edit"), t("menu.slide")],
	};
}

/** Does what a call asks. A problem it meets shows until the next call; a question is the interface's to ask. */
async function answer<Result>(action: () => Result): Promise<Result> {
	setProblem(null);
	try {
		return action();
	} catch (error) {
		if (!(error instanceof Question) && error instanceof Error) setProblem(error.message);
		throw error;
	}
}

function runCommand(id: string, args: Arguments): unknown {
	const command = COMMANDS.get(id);
	if (command === undefined) throw new Error(t("problem.no-command", { command: id }));
	return command.disabled?.() ? undefined : command.run(args);
}

/** Slides without its interface. The open presentation is the tool's one model, so a new session starts with none. */
export function createSession(): HeadlessSession<SlidesSessionState> {
	closePresentation();
	resetNumbering();
	return {
		open: ([file]) =>
			answer(() => {
				if (file !== undefined) openFile(file);
			}),
		run: (id, args = {}) => answer(() => runCommand(id, args)),
		state,
		save: (options = {}) => answer(() => savePresentation(options)),
		commands: () => ["open", "save", ...COMMANDS.keys()],
	};
}
