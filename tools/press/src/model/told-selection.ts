import type { JsonValue } from "@openware/tool-sdk";
import type { PressCellIn } from "@openware/tool-sdk/headless";
import type { OpenDocument } from "./open-document.ts";
import { isCell, lengthOf, storyAt, type Where } from "./places.ts";
import type { Selection, Spot } from "./selection.ts";
import type { Story } from "./stories.ts";

type Entries = Readonly<Record<string, unknown>>;

function entriesOf(value: unknown): Entries {
	return typeof value === "object" && value !== null ? { ...value } : {};
}

/** The nearest spot that a text has to one told of. Throws when it is none. */
function spotIn({ paragraphs }: Story, told: unknown): Spot {
	const { paragraph, offset } = entriesOf(told);
	if (!Number.isSafeInteger(paragraph) || !Number.isSafeInteger(offset)) {
		throw new Error("It is no spot of a text");
	}
	const number = Math.max(1, Math.min(Number(paragraph), paragraphs.length));
	const block = paragraphs[number - 1];
	const most = block === undefined ? 0 : lengthOf(block);
	return { paragraph: number, offset: Math.max(0, Math.min(Number(offset), most)) };
}

/** A cell told of. Throws when the document has no such cell. */
function cellIn(document: OpenDocument, told: unknown): PressCellIn {
	const where = told as Where;
	storyAt(document, where);
	if (!isCell(where)) throw new Error("It is no cell");
	return where;
}

function selectionIn(document: OpenDocument, told: Entries): Selection | undefined {
	if (told.kind === "objects" && Array.isArray(told.names)) {
		return { kind: "objects", names: told.names.filter((name) => typeof name === "string") };
	}
	if (told.kind === "cells" && Array.isArray(told.cells) && told.cells.length > 0) {
		const cells = told.cells.map((cell) => cellIn(document, cell));
		const [anchor, head] = [cellIn(document, told.anchor), cellIn(document, told.head)];
		return { kind: "cells", cells, anchor, head };
	}
	if (told.kind !== "text") return undefined;
	const where = (told.in ?? null) as Where;
	const story = storyAt(document, where);
	const [anchor, head] = [spotIn(story, told.anchor), spotIn(story, told.head)];
	return { kind: "text", in: where, anchor, head };
}

/** What another person's copy of Press says they have selected in the document, or undefined when that is nothing in it. */
export function readSelection(document: OpenDocument, told: JsonValue): Selection | undefined {
	try {
		return selectionIn(document, entriesOf(told));
	} catch {
		return undefined;
	}
}

/** What tells the other copies of Press what is selected: of text that is selected in several places, the last. */
export function toldSelection(selected: Selection): JsonValue {
	if (selected.kind !== "text") return { ...selected } as unknown as JsonValue;
	const { kind, in: where, anchor, head } = selected;
	return { kind, in: where, anchor, head } as unknown as JsonValue;
}
