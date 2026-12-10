import type { Commands } from "../../model/command.ts";
import { arrangePages } from "../../model/document.ts";

/** Reversing the order of every page in the document. */
export const commands: Commands = {
	"document.reverse": { run: () => arrangePages((current) => [...current].reverse()) },
};
