import type { CharacterRange } from "./characters-in.ts";
import { rangeIn } from "./range-in.ts";

/** Paints a range as selected, or takes the paint off. A browser that cannot paint one shows the object's frame alone. */
function paint(name: string, range: Range | null): void {
	if (!("highlights" in CSS)) return;
	if (range === null) CSS.highlights.delete(name);
	else CSS.highlights.set(name, new Highlight(range));
}

/**
 * Marks what is selected of a text while a dialog that stays open beside the slide, such as Find,
 * or a box of several lines in a pane, such as Alt Text, has the focus: the browser shows a
 * selection only where the focus is. Takes the mark off otherwise. Gives whether such a part has
 * the focus, which it then keeps.
 */
export function markBeside(
	name: "slide-text" | "notes-text",
	text: Element | undefined,
	selected: CharacterRange | null,
): boolean {
	const isBeside = document.activeElement?.closest("dialog[aria-modal='false'], textarea") != null;
	const isMarked = isBeside && text !== undefined && selected !== null;
	const range = isMarked ? rangeIn(text, selected) : null;
	paint(name, range);
	range?.startContainer.parentElement?.scrollIntoView({ block: "nearest", inline: "nearest" });
	return isBeside;
}
