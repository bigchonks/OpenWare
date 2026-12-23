import type { Commands } from "../../model/command.ts";
import { mode, redo, redoNames, undo, undoNames } from "../../model/document.ts";

export const commands: Commands = {
	"edit.undo": {
		run: undo,
		disabled: () => undoNames().length === 0 || mode() === "Viewing",
	},
	"edit.redo": {
		run: redo,
		disabled: () => redoNames().length === 0 || mode() === "Viewing",
	},
};
