import { textLine } from "./lines.ts";
import { drawSegment } from "./pdf-line.ts";
import { type Mark, Sketch } from "./sketch.ts";
import type { TextLook } from "./text-look.ts";

/** Text on one line as a page has it, in points. */
interface SketchedText {
	readonly width: number;
	readonly height: number;
	readonly marks: readonly Mark[];
}

/** Draws text of one look on a line of its own. */
export function sketchText(text: string, look: TextLook): SketchedText {
	const { width, height, baseline, segments } = textLine(text, look);
	const canvas = new Sketch();
	const pen = { canvas, write: canvas.write.bind(canvas) };
	for (const segment of segments) drawSegment(pen, segment, baseline);
	return { width, height, marks: canvas.marks };
}
