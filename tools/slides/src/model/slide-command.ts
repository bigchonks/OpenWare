import type { Command } from "./command.ts";
import { currentSlide } from "./document.ts";

/** A command that acts on the current or the selected slides, and so is disabled while there are none. */
export function onSlide(run: Command["run"]): Command {
	return { run, disabled: () => currentSlide() === undefined };
}
