import { choice, wholeNumber } from "../../model/arguments.ts";
import type { Commands } from "../../model/command.ts";
import { type SelectMode, selectSlide } from "../../model/document.ts";

const MODES: readonly SelectMode[] = ["single", "toggle", "range"];

export const commands: Commands = {
	"slide.select": {
		run(args) {
			const position = wholeNumber(args, "slide");
			selectSlide(position, choice(args, "mode", { choices: MODES, usual: "single" }));
		},
	},
};
