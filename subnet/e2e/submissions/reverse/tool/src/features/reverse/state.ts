import type { Commands } from "../../model/commands.ts";
import { changePages, pages } from "../../model/document.ts";
import { reversed } from "./logic/reversed.ts";

/** Whether the document has pages to reverse. */
export function canReverse(): boolean {
	return pages().length > 1;
}

/** Reverses the order of every page. */
export function reverseDocument(): void {
	changePages(reversed(pages()));
}

/** Reverse page order, for the headless session. */
export const commands: Commands = {
	"document.reverse": { run: reverseDocument, enabled: canReverse },
};
