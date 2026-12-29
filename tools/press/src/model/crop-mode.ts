import { createSignal } from "solid-js";
import { isReadOnly, selection } from "./document.ts";

/** The name of the picture in crop mode, or null while none is. */
const [croppedPicture, setCroppedPicture] = createSignal<string | null>(null);

export { croppedPicture, setCroppedPicture };

/** Ends crop mode once its picture is no longer all that is selected, or can no longer change. */
export function endCropElsewhere(): void {
	const selected = selection();
	const names = selected.kind === "objects" ? selected.names : [];
	const isAlone = names.length === 1 && names[0] === croppedPicture();
	if (!isAlone || isReadOnly()) setCroppedPicture(null);
}
