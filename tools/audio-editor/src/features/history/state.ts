import { createSignal } from "solid-js";
import type { Args, Command } from "../../model/command.ts";
import { goToStep, historyStep, historySteps } from "../../model/history.ts";

const [historyOpen, setHistoryOpen] = createSignal(false);

const canUndo = () => historyStep() > 0;
const canRedo = () => historyStep() < historySteps().length - 1;
const undo = () => goToStep(historyStep() - 1);
const redo = () => goToStep(historyStep() + 1);

/** `verb` followed by the name of the change at step `index`, such as Undo Delete, or alone without one. */
function named(verb: string, index: number): string {
	const step = historySteps()[index];
	return step?.name ? `${verb} ${step.name}` : verb;
}

/** Undo and Redo, first in the Edit menu, each named after the change it acts on. */
export const historyCommands: Command[] = [
	{
		id: "history.undo",
		label: "Undo",
		get name() {
			return named("Undo", historyStep());
		},
		keys: "Ctrl+Z",
		enabled: canUndo,
		run: undo,
	},
	{
		id: "history.redo",
		label: "Redo",
		get name() {
			return named("Redo", historyStep() + 1);
		},
		keys: "Ctrl+Y",
		enabled: canRedo,
		run: redo,
	},
];

/** Redo's second shortcut, kept out of the menus. */
export const redoShortcut: Command = {
	id: "history.redo",
	name: "Redo",
	keys: "Ctrl+Shift+Z",
	enabled: canRedo,
	run: redo,
};

export const commands: Command[] = [
	...historyCommands,
	redoShortcut,
	{ id: "history.go", name: "History", run: ({ step }: Args) => goToStep(Number(step)) },
];

/** View > History, which opens the History dialog. */
export const historyViewCommands: Command[] = [
	{ name: "History", run: () => setHistoryOpen(true) },
];

export { historyOpen, setHistoryOpen };
