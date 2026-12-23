import { choice } from "../../model/arguments.ts";
import type { Commands } from "../../model/command.ts";
import { type EditingMode, setMode } from "../../model/document.ts";
import { t } from "../../text.ts";

/** How a document can be worked on so far; Reviewing comes with Track Changes. */
export const MODES: readonly EditingMode[] = ["Editing", "Viewing"];

export const commands: Commands = {
	"tracking.mode": {
		run(args) {
			const chosen = choice(args, "mode", { choices: MODES, usual: undefined });
			if (chosen === undefined) {
				throw new Error(t("problem.choice", { name: "mode", choices: MODES.join(", ") }));
			}
			setMode(chosen);
		},
	},
};
