import { isReadOnly, selection } from "./document.ts";
import type { Layout, PlacedObject } from "./layout.ts";
import { objectAround } from "./places.ts";
import { floats, type SelectedObject, selectedObjects } from "./selected-objects.ts";
import { drawingLayout } from "./shown-layout.ts";

/** The objects on the pages that are selected, or that hold a selected one. */
export function chosenObjects(layout: Layout): PlacedObject[] {
	return [...new Set(selectedObjects(layout).map(({ placed }) => placed))];
}

/** The selected objects that float, without those in the text of another one, which go with that. */
export function floatingObjects(layout: Layout): SelectedObject[] {
	const objects = selectedObjects(layout).filter(floats);
	const names = new Set(objects.map(({ drawing }) => drawing.name));
	return objects.filter(({ placed }) => {
		const around = objectAround(placed.anchored.paragraph.story.where);
		return around === undefined || !names.has(around);
	});
}

/** Whether an object floats and is not in line with text. */
export function isFloating({ drawing }: Pick<PlacedObject, "drawing">): boolean {
	return drawing.wrapping !== "in-line";
}

/** Whether what only a floating object takes is disabled: no selected one floats, or nothing can change. */
export function noneFloats(): boolean {
	if (isReadOnly() || selection().kind !== "objects") return true;
	return !chosenObjects(drawingLayout()).some(isFloating);
}
