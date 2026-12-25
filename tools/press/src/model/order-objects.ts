import { changeParagraphs } from "./change-paragraphs.ts";
import { raisedTo } from "./copy-objects.ts";
import { isFloating } from "./floating-selection.ts";
import { MOST_ORDER } from "./new-object.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";

/** Gives the objects on one side of the text, from back to front, another order. */
type Reorder = (side: readonly AnchoredDrawing[]) => readonly AnchoredDrawing[];

function isBehind({ drawing }: AnchoredDrawing): boolean {
	return drawing.wrapping === "behind";
}

/** Heights from back to front with each above the one before, changed as little as that takes and no more than files can hold. */
function risingHeights(heights: readonly number[]): number[] {
	let last = -1;
	return heights.map((height, at) => {
		const above = heights.length - 1 - at;
		last = Math.min(Math.max(height, last + 1), MOST_ORDER - above);
		return last;
	});
}

/**
 * Has the floating objects drawn in another order on each side of the text. Both sides share their
 * heights, so an object that goes to the other one and comes back finds its old place there.
 */
export function orderObjects(document: OpenDocument, reorder: Reorder): OfficePackage {
	const stacked = document.drawings
		.filter(isFloating)
		.toSorted((one, other) => one.drawing.order - other.drawing.order);
	const behind = reorder(stacked.filter(isBehind)).values();
	const inFront = reorder(stacked.filter((each) => !isBehind(each))).values();
	const ordered = stacked.flatMap((each) => (isBehind(each) ? behind : inFront).next().value ?? []);
	if (ordered.every((each, at) => each === stacked[at])) return document.pack;
	const heights = risingHeights(stacked.map(({ drawing }) => drawing.order));
	const changes = ordered.map(
		({ element, paragraph }, at) =>
			[{ element, story: paragraph.story }, raisedTo(heights[at] ?? at)] as const,
	);
	return changeParagraphs(document, new Map(changes));
}
