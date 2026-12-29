import { selection } from "./document.ts";
import type { SelectedObject } from "./selected-objects.ts";
import { selectedPictures } from "./selected-pictures.ts";
import { drawingLayout } from "./shown-layout.ts";

/** The one selected picture, or undefined where none is selected or more objects are. */
export function onlyPicture(): SelectedObject | undefined {
	const selected = selection();
	const isAlone = selected.kind === "objects" && selected.names.length === 1;
	return isAlone ? selectedPictures(drawingLayout())[0] : undefined;
}
