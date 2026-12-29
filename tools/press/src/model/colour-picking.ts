import { createSignal } from "solid-js";
import { isReadOnly } from "./document.ts";
import { onlyPicture } from "./only-picture.ts";

/** The name of the picture whose colour the next click makes transparent, or null while a click does something else. */
const [clickedPicture, setClickedPicture] = createSignal<string | null>(null);

/** Whether a click on the selected picture makes the colour under it transparent. */
export function isPickingColour(): boolean {
	const name = clickedPicture();
	return name !== null && !isReadOnly() && onlyPicture()?.drawing.name === name;
}

/** Makes the next click on the selected picture one that makes the colour under it transparent. */
export function startPickingColour(): void {
	setClickedPicture(onlyPicture()?.drawing.name ?? null);
}

/** Makes a click do what it always does. */
export function endPickingColour(): void {
	setClickedPicture(null);
}
