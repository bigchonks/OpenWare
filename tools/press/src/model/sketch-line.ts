import { readBorder } from "./border.ts";
import { borderStrokes } from "./border-strokes.ts";
import type { SideLine } from "./box-sides.ts";
import { Sketch } from "./sketch.ts";
import type { SketchedSheet } from "./sketch-sheet.ts";
import type { Theme } from "./theme.ts";
import { element } from "./xml.ts";

const PAPER = { hex: "#FFFFFF" };
const SHEET = { width: 59, height: 39 };
/** The room at each end of the line. */
const MARGIN = 7;

/** Draws a border as a level line across a small sheet. */
export function sketchLine(line: SideLine, theme: Theme): SketchedSheet {
	const sketch = new Sketch();
	sketch.fillArea({ left: 0, top: 0, ...SHEET }, PAPER);
	const border = readBorder(element("w:top", line), theme);
	const across = {
		left: MARGIN,
		top: SHEET.height / 2,
		width: SHEET.width - 2 * MARGIN,
		height: 0,
	};
	for (const { path, colour, width, dashes } of borderStrokes(across, { top: border })) {
		sketch.path(path, undefined, { paint: { hex: colour }, width, dashes });
	}
	return { ...SHEET, marks: sketch.marks };
}
