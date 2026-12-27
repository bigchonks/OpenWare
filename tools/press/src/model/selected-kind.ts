import { currentDocument, selection } from "./document.ts";
import { type Drawing, holdsObject } from "./drawing.ts";
import { objectAround } from "./places.ts";
import { cursorPlace } from "./selection.ts";

function drawingNamed(drawings: readonly Drawing[], name: string): Drawing | undefined {
	const outer = drawings.find((drawing) => holdsObject(drawing, name));
	return outer === undefined || outer.name === name ? outer : drawingNamed(outer.children, name);
}

/** Whether an object of one of some kinds is selected or its text is edited. */
export function isKindSelected(kinds: ReadonlySet<string>): boolean {
	const selected = selection();
	const cursor = objectAround(cursorPlace(selected)?.in ?? null);
	const names = selected.kind === "objects" ? selected.names : [cursor ?? []].flat();
	const drawings = currentDocument().drawings.map(({ drawing }) => drawing);
	return names.some((name) => kinds.has(drawingNamed(drawings, name)?.kind ?? ""));
}
