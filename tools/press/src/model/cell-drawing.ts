import { type BorderStroke, borderStrokes, diagonalStrokes } from "./border-strokes.ts";
import type { Area } from "./pdf-canvas.ts";
import type { CellFrame } from "./table-frame.ts";

/** What of its part of a table a cell itself takes, which the spacing between cells leaves room round. */
export function cellBox({ gaps }: Pick<CellFrame, "gaps">, whole: Area): Area {
	return {
		left: whole.left + gaps.left,
		top: whole.top + gaps.top,
		width: Math.max(0, whole.width - gaps.left - gaps.right),
		height: Math.max(0, whole.height - gaps.top - gaps.bottom),
	};
}

/** The lines of a cell that takes a part of its table: those from corner to corner, those round it, and those of the table outside the spacing between cells. */
export function cellStrokes(frame: CellFrame, whole: Area): BorderStroke[] {
	const box = cellBox(frame, whole);
	return [
		...diagonalStrokes(box, frame.diagonals),
		...borderStrokes(box, frame.borders),
		...borderStrokes(whole, frame.outline),
	];
}
