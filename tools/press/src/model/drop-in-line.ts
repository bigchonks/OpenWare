import type { PressPlace } from "@openware/tool-sdk/headless";
import { carryDrawings } from "./carry-drawings.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import { copyObjects } from "./copy-objects.ts";
import { deleteObject } from "./edit-text.ts";
import { insertedAt } from "./insert-runs.ts";
import { liftedRun } from "./lifted-run.ts";
import { type AnchoredDrawing, type OpenDocument, openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { paragraphAt } from "./places.ts";
import { currentStamp } from "./tracking.ts";

/** The document's package with objects in line somewhere else, and the names they have there. */
interface Dropped {
	readonly pack: OfficePackage;
	readonly names: readonly string[];
}

/** Puts copies of objects in line at a place in the text. */
export function copyInLine(
	document: OpenDocument,
	objects: readonly AnchoredDrawing[],
	place: PressPlace,
): Dropped {
	const copies = copyObjects(document, objects);
	const runs = copies.map(({ run }) => run);
	const change = insertedAt(place.offset, runs);
	return {
		pack: changeParagraphs(document, new Map([[paragraphAt(document, place), change]])),
		names: copies.map(({ name }) => name),
	};
}

/** Moves objects while changes are tracked: they stay as deleted, and copies of them are inserted. */
function moveTracked(
	document: OpenDocument,
	objects: readonly AnchoredDrawing[],
	place: PressPlace,
): Dropped {
	const { pack, names } = copyInLine(document, objects, place);
	const moved = new Set(objects.map(({ drawing }) => drawing.name));
	const left = [...moved].reduce((changed, name) => {
		const before = openDocument(changed);
		const old = before.drawings.find(({ drawing }) => drawing.name === name);
		return old === undefined ? changed : deleteObject(before, old, old.element).pack;
	}, pack);
	return { pack: left, names };
}

/** Moves objects in line to a place in the text. */
export function moveInLine(
	document: OpenDocument,
	objects: readonly AnchoredDrawing[],
	place: PressPlace,
): Dropped {
	if (currentStamp() !== undefined) return moveTracked(document, objects, place);
	const block = paragraphAt(document, place);
	const before = objects.filter(
		({ paragraph, offset }) => paragraph.element === block.element && offset < place.offset,
	);
	const runs = objects.flatMap(
		({ paragraph, element }) => liftedRun(paragraph.element, element) ?? [],
	);
	const arrival = { block, offset: place.offset - before.length, runs };
	return {
		pack: changeParagraphs(document, carryDrawings(objects, [arrival])),
		names: objects.map(({ drawing }) => drawing.name),
	};
}
