import type { PressPlace } from "@openware/tool-sdk/headless";
import { holdsObject } from "./drawing.ts";
import type { OpenDocument } from "./open-document.ts";
import type { Selection } from "./selection.ts";

/** The place in the text that the first selected object is anchored at, or the document's start. */
export function anchorPlace(document: OpenDocument, selected: Selection): PressPlace {
	const [name] = selected.kind === "objects" ? selected.names : [];
	const anchored = document.drawings.find(({ drawing }) => holdsObject(drawing, name));
	if (anchored === undefined) return { in: null, paragraph: 1, offset: 0 };
	const { paragraph, offset } = anchored;
	return { in: paragraph.story.where, paragraph: paragraph.number, offset };
}
