import { foldedDrawing } from "./folded-drawing.ts";
import { maskedDrawing } from "./masked-drawing.ts";
import { movedDrawing } from "./moved-drawing.ts";
import type { Drawing } from "./piece.ts";
import { scatteredDrawing } from "./scattered-drawing.ts";
import { turnedDrawing } from "./turned-drawing.ts";

/** How the transition named `name` is drawn, or undefined for one that no drawing of slides alone tells. */
export function drawingOf(name: string): Drawing | undefined {
	return (
		movedDrawing(name) ??
		maskedDrawing(name) ??
		turnedDrawing(name) ??
		foldedDrawing(name) ??
		scatteredDrawing(name)
	);
}
