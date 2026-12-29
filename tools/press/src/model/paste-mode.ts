import type { Copied } from "./copied.ts";
import { copiedBlocks } from "./copied-blocks.ts";
import type { OpenDocument } from "./open-document.ts";
import { type DeviceOptions, option } from "./options.ts";
import { hasStyleConflict } from "./style-conflicts.ts";

/** How a copy is pasted: any of the choices that the options have. */
export type PasteMode = DeviceOptions["pasteConflict"];

/** How the options have a copy pasted into a document. `isWithin` tells whether it was copied there. */
export function pasteMode(document: OpenDocument, { part }: Copied, isWithin: boolean): PasteMode {
	if (isWithin) return inStyles(option("pasteWithin"));
	const isConflict =
		part !== undefined && hasStyleConflict(part.document, document, copiedBlocks(part));
	return isConflict ? option("pasteConflict") : inStyles(option("pasteBetween"));
}

/** The mode where styles look the same on both sides, so that text in them keeps its look as it is. */
function inStyles(mode: PasteMode): PasteMode {
	return mode === "Keep Source Formatting" ? "Use Destination Styles" : mode;
}
