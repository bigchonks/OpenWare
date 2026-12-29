import { createSignal } from "solid-js";
import type { BackgroundMark } from "./background-removal.ts";
import { croppedPicture } from "./crop-mode.ts";
import { currentDocument, isReadOnly } from "./document.ts";
import type { Drawing } from "./drawing.ts";
import { onlyPicture } from "./only-picture.ts";
import type { Pixels } from "./pixels.ts";

/** A picture whose background is being removed. */
interface BackgroundRemoving {
	/** Its name. */
	readonly name: string;
	/** The file of the image that it shows meanwhile. */
	readonly shown: Uint8Array;
	/** The path of the picture with its background, and its pixels. */
	readonly original: string;
	readonly pixels: Pixels;
	/** For each pixel, 1 where it is background and 0 where it is kept. */
	readonly background: Uint8Array;
	/** The same as an earlier removal left it, or null where the picture had none. */
	readonly before: Uint8Array | null;
	readonly marks: readonly BackgroundMark[];
}

const [started, setRemoving] = createSignal<BackgroundRemoving | null>(null);

export { setRemoving };

/** The file at the path of an image in the document, or undefined where that holds none. */
export function imageFile(path: string | null): Uint8Array | undefined {
	const part = currentDocument().pack.parts.get(path ?? "");
	return part instanceof Uint8Array ? part : undefined;
}

function isShowing(drawing: Drawing | undefined, { name, shown }: BackgroundRemoving): boolean {
	return drawing?.name === name && imageFile(drawing.image) === shown;
}

/** The background removal under way on the selected picture, or undefined while there is none. */
export function removingBackground(): BackgroundRemoving | undefined {
	const removing = started();
	if (removing === null || isReadOnly()) return undefined;
	return isShowing(onlyPicture()?.drawing, removing) ? removing : undefined;
}

/** Ends background removal once its picture is no longer all that is selected, shows another image, is cropped or can no longer change. */
export function endRemovingElsewhere(): void {
	if (removingBackground() === undefined || croppedPicture() !== null) setRemoving(null);
}
