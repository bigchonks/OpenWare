import type { CharacterRange } from "./characters-in.ts";
import { markBeside } from "./mark-beside.ts";
import { showRange } from "./show-range.ts";

/** Puts the focus in the text being edited and shows what is selected of it, or marks that while a dialog beside the slide has the focus. */
export function showCursor(text: HTMLElement | undefined, range: CharacterRange): void {
	if (markBeside("slide-text", text, range) || text === undefined) return;
	text.focus({ preventScroll: true });
	// Behind an open dialog the text takes no focus, and WebKit would forget a selection made then.
	if (document.activeElement === text) showRange(text, range);
}
