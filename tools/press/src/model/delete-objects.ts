import { type Drawing, drawingNamed, holdsObject } from "./drawing.ts";
import { type Change, deleteObject } from "./edit-text.ts";
import { type AnchoredDrawing, type OpenDocument, openDocument } from "./open-document.ts";

/** The object with a name, and the one anchored in the text that it is or is in. */
export function objectNamed(
	document: OpenDocument,
	name: string,
): { readonly anchored: AnchoredDrawing; readonly drawing: Drawing } | undefined {
	const anchored = document.drawings.find((each) => holdsObject(each.drawing, name));
	const drawing = anchored && drawingNamed(anchored.drawing, name);
	return anchored && drawing && { anchored, drawing };
}

/** Deletes the objects with some names, or returns undefined where there are none. */
export function objectsDeleted(
	document: OpenDocument,
	names: readonly string[],
): Change | undefined {
	return names.reduce<Change | undefined>((change, name) => {
		const current = change === undefined ? document : openDocument(change.pack);
		const found = objectNamed(current, name);
		if (found === undefined) return change;
		return deleteObject(current, found.anchored, found.drawing.element);
	}, undefined);
}
