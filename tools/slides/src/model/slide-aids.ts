import type { SlidesGuide } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { documentPackage } from "./document.ts";
import { type DrawingGrid, gridOf, nearestOnGrid } from "./drawing-grid.ts";
import { guidesOf } from "./drawing-guides.ts";
import type { Point } from "./turn-point.ts";
import { view } from "./view.ts";

// What helps a person to place objects in the slide editor, and is no part of the slides: the rulers,
// the grid, the drawing guides and smart guides. The file holds the grid and the guides.

/** Whether View > Ruler and View > Gridlines are on, for the views that have them. */
const [rulerChosen, setRulerChosen] = createSignal(false);
const [gridlinesChosen, setGridlinesChosen] = createSignal(false);
/** Whether a dragged object snaps to what it lines up with. */
const [smartGuides, setSmartGuides] = createSignal(true);

export { gridlinesChosen, setGridlinesChosen, setRulerChosen, setSmartGuides, smartGuides };

/** Shows none of them but smart guides, as a new session does. */
export function resetSlideAids(): void {
	batch(() => {
		setRulerChosen(false);
		setGridlinesChosen(false);
		setSmartGuides(true);
	});
}

/** Whether the view that shows now can have rulers and gridlines. */
export function takesRulers(): boolean {
	return view() === "normal";
}

/** Whether the view that shows now can have drawing guides. */
export function takesGuides(): boolean {
	return view() === "normal" || view() === "outline";
}

/** Whether the rulers show beside the slide editor. */
export function hasRulers(): boolean {
	return rulerChosen() && takesRulers();
}

/** Whether the grid shows over the slide. */
export function hasGridlines(): boolean {
	return gridlinesChosen() && takesRulers();
}

/** The drawing guides of the open presentation, shown or not. */
export function drawingGuides(): readonly SlidesGuide[] {
	const pack = documentPackage();
	return pack === null ? [] : guidesOf(pack).guides;
}

/** The drawing guides that show over the slide. */
export function shownGuides(): readonly SlidesGuide[] {
	const pack = documentPackage();
	if (pack === null || !takesGuides()) return [];
	const { shown, guides } = guidesOf(pack);
	return shown ? guides : [];
}

/** The grid of the open presentation, or null while none is open. */
export function drawingGrid(): DrawingGrid | null {
	const pack = documentPackage();
	return pack === null ? null : gridOf(pack);
}

/** Where a corner of an object lands that is drawn or dragged to a point of the slide: on the grid while objects snap to it, unless Alt keeps it free. */
export function snappedPoint(point: Point, isFree: boolean): Point {
	const grid = drawingGrid();
	return grid === null || !grid.snaps || isFree ? point : nearestOnGrid(point, grid.spacing);
}
