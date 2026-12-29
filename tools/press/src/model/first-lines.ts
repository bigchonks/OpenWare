import type { Box } from "./flow.ts";
import { headingLevel } from "./headings.ts";
import type { OpenDocument } from "./open-document.ts";

/** Boxes with only the first line of each paragraph that is no heading. Rows of tables stay whole. */
export function firstLines(document: OpenDocument, boxes: readonly Box[]): Box[] {
	return boxes.flatMap((box) => {
		if (box.kind === "row" || Number.isFinite(headingLevel(document, box.block))) return [box];
		if (box.line.start > 0) return [];
		return [{ ...box, after: document.looks.paragraph(box.block).look.spacing.after }];
	});
}
