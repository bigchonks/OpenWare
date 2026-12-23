import { choice } from "../../model/arguments.ts";
import type { Commands } from "../../model/command.ts";
import { selectedObjects } from "../../model/object-selection.ts";
import { openTaskPane } from "../../model/task-pane.ts";

/** The sections the Format Shape pane has so far. */
const SECTIONS = ["fill"] as const;

export const commands: Commands = {
	"format.shape-pane": {
		run(args) {
			choice(args, "section", { choices: SECTIONS, usual: "fill" });
			openTaskPane("format-shape");
		},
		disabled: () => selectedObjects().length === 0,
	},
};
