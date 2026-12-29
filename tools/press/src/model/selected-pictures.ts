import type { Layout } from "./layout.ts";
import { type SelectedObject, selectedObjects } from "./selected-objects.ts";

/** The selected objects that are pictures, in the order of the selection. */
export function selectedPictures(layout: Layout): SelectedObject[] {
	return selectedObjects(layout).filter(({ drawing }) => drawing.kind === "picture");
}
