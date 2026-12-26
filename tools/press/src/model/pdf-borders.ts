import { type BorderStroke, type Borders, borderStrokes } from "./border-strokes.ts";
import type { Area } from "./pdf-canvas.ts";
import type { Surface } from "./pdf-pen.ts";

export function drawStrokes(canvas: Surface, strokes: readonly BorderStroke[]): void {
	for (const { path, width, dashes, colour } of strokes) {
		canvas.path(path, undefined, { paint: { hex: colour }, width, dashes });
	}
}

/** Draws the lines at the sides of an area, the middle of each on its edge, that reach to the outside of the others. */
export function drawBorders(canvas: Surface, area: Area, borders: Borders): void {
	drawStrokes(canvas, borderStrokes(area, borders));
}
