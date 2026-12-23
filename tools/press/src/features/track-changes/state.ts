import { requiredChoice } from "../../model/arguments.ts";
import type { Commands } from "../../model/command.ts";
import { type EditingMode, setMode } from "../../model/document.ts";

/** How a document can be worked on so far; Reviewing comes with Track Changes. */
export const MODES: readonly EditingMode[] = ["Editing", "Viewing"];

export const commands: Commands = {
	"tracking.mode": {
		run(args) {
			setMode(requiredChoice(args, "mode", MODES));
		},
	},
};
