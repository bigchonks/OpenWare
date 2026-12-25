import type { LookedPiece } from "./looks.ts";
import type { OpenDocument } from "./open-document.ts";
import type { ParagraphBlock } from "./stories.ts";

/** The pieces of a paragraph that a text file holds: neither hidden text nor what tracked changes delete. */
export function shownPieces({ looks }: OpenDocument, block: ParagraphBlock): LookedPiece[] {
	return looks
		.paragraph(block)
		.pieces.filter(({ look, change }) => !look.hidden && change !== "deleted");
}
