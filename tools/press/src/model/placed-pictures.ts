import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { threadOfText } from "./commented-text.ts";
import { currentDocument, isReadOnly, selection, typingFormat } from "./document.ts";
import { holdsObject } from "./drawing.ts";
import type { Change } from "./edit-text.ts";
import { insertPictures } from "./insert-pictures.ts";
import type { OpenDocument } from "./open-document.ts";
import { fittedSize, naturalSize } from "./original-size.ts";
import type { ReadyPicture } from "./ready-picture.ts";
import { cursorPlace, rangeOf, type Selection } from "./selection.ts";
import { currentLayout } from "./state.ts";
import { columnIn } from "./text-column.ts";
import { withChosenWrapping } from "./wrapped-pictures.ts";

/** Whether no picture can go where the selection is: while the document is only looked at, and in a comment. */
export function takesNoPicture(): boolean {
	const where = cursorPlace(selection())?.in ?? null;
	return isReadOnly() || threadOfText(currentDocument(), where) !== undefined;
}

/** The place after the last of some objects: after its character, or at its anchor for one that floats. */
function placeAfter({ drawings }: OpenDocument, names: readonly string[]): PressPlace | undefined {
	const last = drawings.findLast(({ drawing }) => names.some((name) => holdsObject(drawing, name)));
	if (last === undefined) return undefined;
	const { drawing, offset, paragraph } = last;
	const after = drawing.wrapping === "in-line" ? offset + 1 : offset;
	return { in: paragraph.story.where, paragraph: paragraph.number, offset: after };
}

/** The range that something inserted takes the place of: the selected text, or no text at the cursor or after the selected objects. */
export function rangeToFill(document: OpenDocument, selected: Selection): PressRange | undefined {
	if (selected.kind === "text") return rangeOf(selected);
	const place =
		selected.kind === "objects" ? placeAfter(document, selected.names) : cursorPlace(selected);
	if (place === undefined) return undefined;
	const { in: where, paragraph, offset } = place;
	return { in: where, paragraph, start: offset, to: paragraph, end: offset };
}

/** The room for a picture: as wide as the column or cell it goes in, and as high as the page's text. */
function roomForPicture() {
	const layout = currentLayout();
	const { page, width } = columnIn(layout);
	const { height = 0, margins = { top: 0, bottom: 0 } } = layout.pages[page] ?? {};
	return {
		width: Math.max(1, width),
		height: Math.max(1, height - margins.top - margins.bottom),
	};
}

/** Puts pictures where the selection is, no larger than there is room for, and selects them. Undefined where none can go. */
export function picturesPlaced(pictures: readonly ReadyPicture[]): Change | undefined {
	const document = currentDocument();
	const range = rangeToFill(document, selection());
	if (takesNoPicture() || range === undefined) return undefined;
	const room = roomForPicture();
	const sized = pictures.map((picture) => ({
		picture,
		size: fittedSize(naturalSize(picture), room, 1),
	}));
	return withChosenWrapping(insertPictures(document, range, sized, typingFormat()));
}
