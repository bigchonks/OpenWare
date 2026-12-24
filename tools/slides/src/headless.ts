import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { type AlignTo, commands as align, alignTo, resetAlignTo } from "./features/align/state.ts";
import { commands as bullets, pressedLists } from "./features/bullets/state.ts";
import { commands as fill } from "./features/fill/state.ts";
import { commands as font, fontState, resetColours } from "./features/font/state.ts";
import { commands as formatPane } from "./features/format-pane/state.ts";
import { commands as group } from "./features/group/state.ts";
import { commands as moveResize } from "./features/move-resize/state.ts";
import { commands as order } from "./features/order/state.ts";
import { commands as outline } from "./features/outline/state.ts";
import { commands as paragraph, pressedAlignments } from "./features/paragraph/state.ts";
import { commands as rotate } from "./features/rotate/state.ts";
import { commands as save, savePresentation } from "./features/save/state.ts";
import { commands as selection } from "./features/selection/state.ts";
import { commands as shapes } from "./features/shapes/state.ts";
import { commands as slides } from "./features/slides/state.ts";
import { fitChangedText, commands as text, textFrames } from "./features/text/state.ts";
import {
	openFile,
	resetNumbering,
	statusText,
	commands as workspace,
} from "./features/workspace/state.ts";
import { resetShapes } from "./model/chosen-shape.ts";
import { type Arguments, type Command, Question } from "./model/command.ts";
import { closePresentation, documentPackage, setProblem } from "./model/document.ts";
import { recentColours } from "./model/recent-colours.ts";
import { type DocumentState, documentState } from "./model/state.ts";
import { closeTaskPane } from "./model/task-pane.ts";
import { t } from "./text.ts";

/** Slides' state as this build answers it. */
export type SlidesSessionState = DocumentState & {
	readonly disabled: readonly string[];
	readonly menus: readonly string[];
	readonly recentColours: readonly string[];
	/** What Arrange > Align lines objects up with now. */
	readonly alignTo: AlignTo;
} & ReturnType<typeof fontState>;

/** Every command this build implements, by id: each feature's state.ts exports its own. */
const COMMANDS = new Map<string, Command>(
	Object.entries({
		...save,
		...workspace,
		...selection,
		...slides,
		...text,
		...font,
		...paragraph,
		...bullets,
		...fill,
		...outline,
		...formatPane,
		...moveResize,
		...rotate,
		...order,
		...group,
		...align,
		...shapes,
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
	return [...COMMANDS].flatMap(([id, command]) => (command.disabled?.() ? [id] : []));
}

function state(): SlidesSessionState {
	const { fontBoxes, pressed } = fontState();
	return {
		...documentState(statusText()),
		disabled: disabledCommands(),
		menus: [
			t("menu.file"),
			t("menu.edit"),
			t("menu.slide"),
			t("menu.format"),
			t("menu.arrange"),
			t("menu.insert"),
		],
		recentColours: recentColours(),
		alignTo: alignTo(),
		fontBoxes,
		pressed: [...pressed, ...pressedAlignments(), ...pressedLists()],
	};
}

/** Does what a call asks. A problem it meets shows until the next call; a question is the interface's to ask. */
async function answer<Result>(action: () => Result | Promise<Result>): Promise<Result> {
	setProblem(null);
	try {
		return await action();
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

/** Runs a command, then fits the text boxes whose text or size it changed. A font that does not load leaves them as they are. */
async function runAndFit(id: string, args: Arguments): Promise<unknown> {
	const [pack, frames] = [documentPackage(), textFrames()];
	const result = await runCommand(id, args);
	if (documentPackage() !== pack) await fitChangedText(frames).catch(() => undefined);
	return result;
}

/** Slides without its interface. The open presentation is the tool's one model, so a new session starts with none. */
export function createSession(): HeadlessSession<SlidesSessionState> {
	closePresentation();
	resetNumbering();
	resetColours();
	closeTaskPane();
	resetShapes();
	resetAlignTo();
	return {
		open: ([file]) =>
			answer(() => {
				if (file !== undefined) openFile(file);
			}),
		run: (id, args = {}) => answer(() => runAndFit(id, args)),
		state,
		save: (options = {}) => answer(() => savePresentation(options)),
		commands: () => ["open", ...COMMANDS.keys()],
	};
}
