import { createSignal } from "solid-js";
import type { OpenDocument } from "./open-document.ts";
import type { CellUnit } from "./table-grid.ts";

/** What was cut or copied in Press, with its formatting. */
export interface CopiedPart {
	readonly kind: "text" | "cells" | "objects";
	/** A document of its own that holds nothing else but what follows the last copied table. */
	readonly document: OpenDocument;
	/** Whether the last paragraph was copied with its mark, so that what comes next starts a paragraph. */
	readonly endsInMark: boolean;
	/** Whether it is text made of whole words, which spaces are kept right around. */
	readonly isWords: boolean;
	/** What the copied cells are the whole of. */
	readonly unit: CellUnit | undefined;
}

/** What was cut or copied last. */
export interface Copied {
	/** What other apps are given of it, empty for objects. */
	readonly text: string;
	/** Undefined where the text is all there is, as for the address of a link. */
	readonly part?: CopiedPart;
	/** The number of the opening of the document that it was copied from. */
	readonly opening?: number;
}

/** What Paste puts in, as a page may not read the browser's clipboard itself. */
const [copied, setCopied] = createSignal<Copied | null>(null);

export { copied, setCopied };
