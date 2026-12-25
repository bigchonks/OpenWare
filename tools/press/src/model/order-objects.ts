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

/** The floating objects from back to front, whichever side of the text they are on. */
function stackedObjects({ drawings }: OpenDocument): AnchoredDrawing[] {
	return drawings
		.filter(isFloating)
		.toSorted((one, other) => one.drawing.order - other.drawing.order);
}

/** Gives objects their places in the drawing order, by their heights. */
function atHeights(
	document: OpenDocument,
	heights: readonly (readonly [AnchoredDrawing, number])[],
): OfficePackage {
	const changes = heights.map(
		([{ element, paragraph }, height]) =>
			[{ element, story: paragraph.story }, raisedTo(height)] as const,
	);
	return changeParagraphs(document, new Map(changes));
}

/** The document's package with `count` places in the drawing order from that of a floating object on for what comes in its place. */
export function withRoomInOrder(
	document: OpenDocument,
	object: AnchoredDrawing,
	count: number,
): OfficePackage {
	const slots = stackedObjects(document).flatMap((each) =>
		each.element === object.element ? Array.from({ length: count }, () => each) : [each],
	);
	const heights = risingHeights(slots.map(({ drawing }) => drawing.order));
	const moved = slots.flatMap((each, at) => {
		const height = heights[at] ?? at;
		const isFirst = slots.indexOf(each) === at;
		return isFirst && height !== each.drawing.order ? [[each, height] as const] : [];
	});
	return moved.length === 0 ? document.pack : atHeights(document, moved);
}

/**
 * Has the floating objects drawn in another order on each side of the text. Both sides share their
 * heights, so an object that goes to the other one and comes back finds its old place there.
 */
export function orderObjects(document: OpenDocument, reorder: Reorder): OfficePackage {
	const stacked = stackedObjects(document);
	const behind = reorder(stacked.filter(isBehind)).values();
	const inFront = reorder(stacked.filter((each) => !isBehind(each))).values();
	const ordered = stacked.flatMap((each) => (isBehind(each) ? behind : inFront).next().value ?? []);
	if (ordered.every((each, at) => each === stacked[at])) return document.pack;
	const heights = risingHeights(stacked.map(({ drawing }) => drawing.order));
	return atHeights(
		document,
		ordered.map((each, at) => [each, heights[at] ?? at] as const),
	);
}
