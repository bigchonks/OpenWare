import type { PressIn } from "@openware/tool-sdk/headless";
import { currentDocument, hidesBody, selection } from "./document.ts";
import { holdsObject } from "./drawing.ts";
import { type HeaderPlace, headerPlace } from "./header-place.ts";
import type { OpenDocument } from "./open-document.ts";
import type { Where } from "./places.ts";
import { cursorPlace, type Selection } from "./selection.ts";

/** The header or footer that a text is in, also as the text of an object there. */
export function headerAround({ drawings }: OpenDocument, where: Where): HeaderPlace | undefined {
	let around: PressIn | null = where;
	while (around !== null && ("object" in around || "table" in around)) {
		if ("table" in around) {
			around = around.in ?? null;
			continue;
		}
		const { object } = around;
		const anchored = drawings.find(({ drawing }) => holdsObject(drawing, object));
		around = anchored?.paragraph.story.where ?? null;
	}
	return headerPlace(around);
}

function selectedText(selected: Selection): Where {
	if (selected.kind !== "objects") return cursorPlace(selected)?.in ?? null;
	const [object] = selected.names;
	return object === undefined ? null : { object };
}

/** The header or footer that is edited: the one with the cursor or the selected object. */
export function editedHeader(): HeaderPlace | undefined {
	return headerAround(currentDocument(), selectedText(selection()));
}

/** Whether the text of the body shows, which it always does but while a header or footer is edited without it. */
export function isBodyShown(): boolean {
	return !hidesBody() || editedHeader() === undefined;
}
