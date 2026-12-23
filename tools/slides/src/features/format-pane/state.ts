import { choice, finiteNumber } from "../../model/arguments.ts";
import type { Commands } from "../../model/command.ts";
import { selectedObjects } from "../../model/object-selection.ts";
import { openTaskPane, PANE_SECTIONS, paneSection } from "../../model/task-pane.ts";
import { turningObjects, turnObjects } from "../../model/turn-objects.ts";

export const commands: Commands = {
	"format.shape-pane": {
		run(args) {
			const section = choice(args, "section", { choices: PANE_SECTIONS, usual: paneSection() });
			openTaskPane("format-shape", section);
		},
		disabled: () => selectedObjects().length === 0,
	},
	// Only the rotation can be set so far.
	"object.size": {
		run(args) {
			const rotation = finiteNumber(args, "rotation");
			turnObjects((object) => rotation - object.rotation);
		},
		disabled: () => turningObjects().length === 0,
	},
};
