import { bodySelection, currentDocument } from "./document.ts";
import { lengthOf, storyAt } from "./places.ts";
import { cursorAt, cursorPlace, type Selection } from "./selection.ts";

/** What was selected in the body before a header was edited, or the cursor near it where the text there has changed since. */
export function returnSelection(): Selection {
	const before = bodySelection();
	const place = cursorPlace(before);
	if (before.kind !== "text" || place === undefined) return before;
	const { paragraphs } = storyAt(currentDocument(), place.in);
	const isThere = [before.anchor, before.head].every(({ paragraph, offset }) => {
		const found = paragraphs[paragraph - 1];
		return found !== undefined && offset <= lengthOf(found);
	});
	if (isThere) return before;
	const paragraph = Math.min(place.paragraph, paragraphs.length);
	const block = paragraphs[paragraph - 1];
	const offset = block === undefined ? 0 : Math.min(place.offset, lengthOf(block));
	return cursorAt({ in: place.in, paragraph, offset });
}
