import { type Drawing, drawingNamed, holdsObject } from "./drawing.ts";
import { type Change, deleteObject } from "./edit-text.ts";
import { fitGroups } from "./fit-groups.ts";
import { type AnchoredDrawing, type OpenDocument, openDocument } from "./open-document.ts";
import { drawingLayout } from "./shown-layout.ts";
import type { XmlElement } from "./xml.ts";

/** The object with a name, and the one anchored in the text that it is or is in. */
export function objectNamed(
	document: OpenDocument,
	name: string,
): { readonly anchored: AnchoredDrawing; readonly drawing: Drawing } | undefined {
	const anchored = document.drawings.find((each) => holdsObject(each.drawing, name));
	const drawing = anchored && drawingNamed(anchored.drawing, name);
	return anchored && drawing && { anchored, drawing };
}

/** The group right around an element that draws an object, or undefined for one in none. */
function groupAround(drawing: Drawing, inner: Drawing): Drawing | undefined {
	if (drawing.children.includes(inner)) return drawing;
	const holder = drawing.children.find((child) => holdsObject(child, inner.name));
	return holder && groupAround(holder, inner);
}

/** The element that goes with an object: its own, or that of the group around it where that would hold nothing more. */
function leavingElement(anchored: AnchoredDrawing, drawing: Drawing): XmlElement {
	const group = groupAround(anchored.drawing, drawing);
	const isLast = group?.kind === "group" && group.children.length === 1;
	return isLast ? leavingElement(anchored, group) : drawing.element;
}

/** Deletes the objects with some names, or returns undefined where there are none. The groups that others leave go on enclosing the rest. */
export function objectsDeleted(
	document: OpenDocument,
	names: readonly string[],
): Change | undefined {
	const layout = drawingLayout();
	const change = names.reduce<Change | undefined>((before, name) => {
		const current = before === undefined ? document : openDocument(before.pack);
		const found = objectNamed(current, name);
		if (found === undefined) return before;
		return deleteObject(current, found.anchored, leavingElement(found.anchored, found.drawing));
	}, undefined);
	if (change === undefined) return undefined;
	const groups = layout.objects.filter(({ drawing }) =>
		drawing.children.some((child) => names.some((name) => holdsObject(child, name))),
	);
	return { ...change, pack: fitGroups(layout, change.pack, groups) };
}
