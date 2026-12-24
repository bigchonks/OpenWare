import { batch } from "solid-js";
import { highestId, withInFront } from "./add-object.ts";
import type { PlacedCopy } from "./clipboard.ts";
import { newCopies } from "./copy-objects.ts";
import { copyRelated, type ElementOrigin } from "./copy-related.ts";
import { changeSlide, currentSlide, documentPackage } from "./document.ts";
import { moveObjects, movingObjects } from "./move-objects.ts";
import { everyObject } from "./object-selection.ts";
import { readPart, withPart } from "./package.ts";
import { placeOnSlide } from "./place-on-slide.ts";
import type { Point } from "./turn-point.ts";
import { findChild, replaceElement } from "./xml.ts";

/** How far right and down of the last one a copy lies, in points. */
export const COPY_STEP = 35 / 3;

/** How near two corners are, in points, that count as the same place. */
const NEAR = 0.1;

/** How far right and down objects with these top-left corners go, so that none lies right on an object of the current slide. */
function freeOffset(corners: readonly Point[]): number {
	const taken = everyObject(currentSlide()?.objects ?? []).map(placeOnSlide);
	const isTaken = (x: number, y: number) =>
		taken.some(({ left, top }) => Math.abs(left - x) < NEAR && Math.abs(top - y) < NEAR);
	let offset = 0;
	while (corners.some(({ x, y }) => isTaken(x + offset, y + offset))) offset += COPY_STEP;
	return offset;
}

/** Puts copied objects in front of the others on the current slide, where they were or beside what lies there, in one change. They are what is selected after. */
export function pasteObjects(copied: readonly PlacedCopy[], origin: ElementOrigin): void {
	const [start, slide] = [documentPackage(), currentSlide()];
	if (start === null || slide === undefined) return;
	const elements = copied.map(({ element }) => element);
	const related = copyRelated(start, slide.path, origin, elements);
	const ready = copied.flatMap(({ object }, index) => {
		const element = related.elements[index];
		return element === undefined ? [] : [{ object, element }];
	});
	const root = readPart(related.pack, slide.path);
	const tree = findChild(root, "p:cSld/p:spTree");
	if (tree === undefined) return;
	const copies = newCopies(ready, slide.objects, highestId(root));
	const offset = freeOffset(copied.map(({ corner }) => corner));
	const changed = replaceElement(root, tree, withInFront(tree, copies.elements));
	batch(() => {
		changeSlide(withPart(related.pack, slide.path, changed), {
			names: new Set(copies.names),
			text: null,
		});
		moveObjects(movingObjects(), () => ({ x: offset, y: offset }));
	});
}
