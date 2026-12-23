import { batch, createSignal } from "solid-js";
import type { ShapeId } from "./shape-gallery.ts";

/** How many shapes Recently Used Shapes holds. */
const MOST_RECENT = 10;

/** The shape that the next click or drag on the slide draws, or null while none is chosen. */
const [chosenShape, setChosenShape] = createSignal<ShapeId | null>(null);
/** The shapes chosen last, the latest first. */
const [recentShapes, setRecentShapes] = createSignal<readonly ShapeId[]>([]);

export { chosenShape, recentShapes };

export function chooseShape(id: ShapeId): void {
	batch(() => {
		setChosenShape(id);
		setRecentShapes((recent) =>
			[id, ...recent.filter((each) => each !== id)].slice(0, MOST_RECENT),
		);
	});
}

/** Takes the choice of a shape back, as Escape does, or ends it once the shape is drawn. */
export function forgetChosenShape(): void {
	setChosenShape(null);
}

/** Starts with no shape chosen or used, as a new session does. */
export function resetShapes(): void {
	setChosenShape(null);
	setRecentShapes([]);
}
