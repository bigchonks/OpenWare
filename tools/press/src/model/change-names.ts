import { changeParagraphs, type ParagraphChange } from "./change-paragraphs.ts";
import type { FoundObject } from "./links.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";

/** The document's package with a change to the elements that name some objects. One without such an element stays as it is. */
export function changeNames(
	document: Pick<OpenDocument, "pack">,
	objects: readonly FoundObject[],
	change: ParagraphChange,
): OfficePackage {
	const changes = objects.flatMap(({ drawing: { names }, paragraph: { story } }) =>
		names === undefined ? [] : [[{ element: names, story }, change] as const],
	);
	return changeParagraphs(document, new Map(changes));
}
