import type { PressRange } from "@openware/tool-sdk/headless";
import { applyEdit, currentDocument, isReadOnly, selection, typingFormat } from "./document.ts";
import { replaceWithRuns } from "./insert-runs.ts";
import { placeholderAt } from "./placeholders.ts";
import { rangeOf } from "./selection.ts";
import type { XmlElement } from "./xml.ts";

/** Makes the runs that are inserted, `look` being the w:rPr of text typed there. */
type RunMaker = (look: XmlElement | undefined) => readonly XmlElement[];

/** The text that what is inserted takes the place of, empty at a cursor, or undefined while cells or objects are selected. */
export function rangeAtCursor(): PressRange | undefined {
	const selected = selection();
	if (selected.kind !== "text") return undefined;
	return placeholderAt(currentDocument(), selected) ?? rangeOf(selected);
}

/** Whether nothing can be inserted at the cursor: while Viewing, and while cells or objects are selected. */
export function takesNoInsertion(): boolean {
	return isReadOnly() || selection().kind !== "text";
}

/** Puts runs in place of the selected text or placeholder, `make` telling which go into a range, as a step of Undo by the name given. */
export function insertAtCursor(
	name: string,
	make: (range: PressRange) => RunMaker,
	repeat: () => void,
): void {
	const range = rangeAtCursor();
	if (range === undefined) return;
	const change = replaceWithRuns(currentDocument(), range, typingFormat(), make(range));
	applyEdit({ ...change, name, repeat });
}
