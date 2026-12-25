import type { Glyph } from "@pdf-lib/fontkit";
import { type OutlinePath, Pen } from "./outline-path.ts";

/** A step of a path as SVG writes it: its letter, then its numbers. */
const STEP = /([MLQCZ])([^MLQCZ]*)/g;

/** Draws a step of a letter's path, whose numbers are its points across and up. */
function drawStep(pen: Pen, command: string, numbers: readonly number[]): void {
	const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = numbers;
	if (command === "M") pen.move(a, b);
	else if (command === "L") pen.line([a, b]);
	else if (command === "Q") pen.bend([a, b], [c, d]);
	else if (command === "C") pen.curve([a, b], [c, d], [e, f]);
	else pen.close();
}

/** The outline of a letter in its font's units, which count up from its baseline. */
export function letterOutline(glyph: Glyph): OutlinePath {
	const pen = new Pen();
	for (const [, command = "", numbers = ""] of glyph.path.toSVG().matchAll(STEP)) {
		drawStep(pen, command, numbers.split(" ").map(Number));
	}
	return pen.path();
}
