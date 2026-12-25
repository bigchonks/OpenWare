import { isReadOnly, selection } from "./document.ts";
import type { Layout, PlacedObject } from "./layout.ts";
import { selectedObjects } from "./selected-objects.ts";
import { drawingLayout } from "./shown-layout.ts";

/** The objects on the pages that are selected, or that hold a selected one. */
export function chosenObjects(layout: Layout): PlacedObject[] {
	return [...new Set(selectedObjects(layout).map(({ placed }) => placed))];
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
