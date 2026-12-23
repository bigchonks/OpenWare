import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { wholeNumber } from "../../model/arguments.ts";
import type { Command, Commands } from "../../model/command.ts";
import { mode, redo, redoNames, repeatLast, undo, undoNames } from "../../model/document.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { t } from "../../text.ts";

/** Redo and Repeat: each brings back the change undone last, or with none makes the last change again. */
const redoOrRepeat: Command = {
	run: () => (redoNames().length > 0 ? redo() : repeatLast()),
	disabled: () => mode() === "Viewing" || (redoNames().length === 0 && undoNames().length === 0),
};

export const commands: Commands = {
	"edit.undo": {
		run: () => undo(),
		disabled: () => undoNames().length === 0 || mode() === "Viewing",
	},
	"edit.redo": redoOrRepeat,
	"edit.repeat": redoOrRepeat,
	"edit.undo-to": {
		run(args) {
			const step = wholeNumber(args, "step");
			if (step < 1 || step > undoNames().length) throw new Error(t("problem.no-change", { step }));
			undo(step);
		},
		disabled: () => mode() === "Viewing",
	},
};

/** What the interface shows of the session's state for undoing. */
export interface UndoState {
	readonly disabled: readonly string[];
	/** The names of the changes that can be undone and redone, each with the next one first. */
	readonly undo: readonly string[];
	readonly redo: readonly string[];
}

/** The actions of the Quick Access toolbar and the keys, and the items of the Edit menu, as the session's state has them now. */
export function undoActions(session: HeadlessSession, { disabled, ...names }: UndoState) {
	const [undoable] = names.undo;
	const [redoable] = names.redo;
	const repeatable = redoable === undefined ? undoable : undefined;
	const action = (command: string, label: string, ...shortcuts: readonly string[]): MenuAction => ({
		label,
		shortcuts,
		disabled: disabled.includes(command),
		run: () => void session.run(command),
	});
	const undoLabel =
		undoable === undefined ? t("edit.undo") : t("edit.undo-change", { change: undoable });
	const redoLabel =
		redoable === undefined ? t("edit.redo") : t("edit.redo-change", { change: redoable });
	const repeatLabel =
		repeatable === undefined ? t("edit.repeat") : t("edit.repeat-change", { change: repeatable });
	const undoAction = action("edit.undo", undoLabel, "Ctrl+Z", "Alt+Backspace");
	const redoAction = action("edit.redo", redoLabel, "Ctrl+Y", "Alt+Shift+Backspace");
	const repeatAction = action("edit.repeat", repeatLabel, "F4", "Alt+Enter");
	return {
		run: {
			undo: undoAction,
			redo: repeatable === undefined ? redoAction : { ...redoAction, label: repeatLabel },
			repeat: repeatAction,
		},
		/** In the menu, unlike the toolbar, Redo never repeats and Repeat never redoes. */
		menu: [
			undoAction,
			{ ...redoAction, disabled: redoAction.disabled || redoable === undefined },
			{ ...repeatAction, disabled: repeatAction.disabled || repeatable === undefined },
		],
	};
}
