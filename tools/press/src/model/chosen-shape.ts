import { batch, createSignal } from "solid-js";
import type { ShapeId } from "./shape-gallery.ts";

/** How many shapes Recently Used Shapes holds. */
const MOST_RECENT = 10;

interface ChosenShape {
	readonly id: ShapeId;
	/** Whether it stays chosen once it is drawn, as in Lock Drawing Mode. */
	readonly isLocked: boolean;
}

/** The shape that the next click or drag on a page draws, or null while none is chosen. */
const [chosenShape, setChosenShape] = createSignal<ChosenShape | null>(null);
/** The shapes chosen last, the latest first. */
const [recentShapes, setRecentShapes] = createSignal<readonly ShapeId[]>([]);

export { chosenShape, recentShapes };

export function chooseShape(chosen: ChosenShape): void {
	const { id } = chosen;
	batch(() => {
		setChosenShape(chosen);
		setRecentShapes((recent) =>
			[id, ...recent.filter((each) => each !== id)].slice(0, MOST_RECENT),
		);
	});
}

/** Takes the choice of a shape back, as Escape does. */
export function forgetChosenShape(): void {
	setChosenShape(null);
}

/** Ends the choice of a shape as one is drawn, unless it is locked. */
export function spendChosenShape(): void {
	if (chosenShape()?.isLocked !== true) setChosenShape(null);
}

/** Starts with no shape chosen or used, as a new session does. */
export function resetShapes(): void {
	setChosenShape(null);
	setRecentShapes([]);
}
