import { objectNamed } from "./delete-objects.ts";
import { currentDocument, selection } from "./document.ts";
import { withInside } from "./new-object.ts";
import { objectAround } from "./places.ts";
import { cursorPlace } from "./selection.ts";
import type { TextShape } from "./shape-text.ts";

/** The kinds of object that hold text and take a fill. */
const HOLDERS: ReadonlySet<string> = new Set(["shape", "text-box"]);

/** The shapes and text boxes that an object with a name is or holds. */
export function shapesNamed(name: string): TextShape[] {
	const found = objectNamed(currentDocument(), name);
	if (found === undefined) return [];
	const { anchored, drawing } = found;
	return withInside(drawing)
		.filter(({ kind }) => HOLDERS.has(kind))
		.map((each) => ({ anchored, drawing: each }));
}

/** The selected shapes and text boxes, those in selected groups too, or the one whose text is edited. */
export function chosenShapes(): TextShape[] {
	const selected = selection();
	if (selected.kind === "objects") return [...new Set(selected.names)].flatMap(shapesNamed);
	const around = objectAround(cursorPlace(selected)?.in ?? null);
	return around === undefined ? [] : shapesNamed(around);
}
