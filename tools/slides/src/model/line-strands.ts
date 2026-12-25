import type { DrawnLine } from "./line.ts";
import { arrowCover } from "./line-arrow.ts";
import { isOpenPath, type OutlinePath } from "./outline-path.ts";
import { parallelPath } from "./parallel-path.ts";
import { shortenPath } from "./shorten-path.ts";
import { sketchPath } from "./sketch-path.ts";

/** One of the parallel lines that a line is made of. Lengths are shares of the whole line's width. */
interface Strand {
	/** How far its middle lies from the whole line's, inward or below it. */
	readonly offset: number;
	readonly width: number;
}

const WHOLE: readonly Strand[] = [{ offset: 0, width: 1 }];

/** The parallel lines of each compound type, the outer one first. */
const STRANDS: Readonly<Record<string, readonly Strand[]>> = {
	dbl: [
		{ offset: -1 / 3, width: 1 / 3 },
		{ offset: 1 / 3, width: 1 / 3 },
	],
	thickThin: [
		{ offset: -0.2, width: 0.6 },
		{ offset: 0.4, width: 0.2 },
	],
	thinThick: [
		{ offset: -0.4, width: 0.2 },
		{ offset: 0.2, width: 0.6 },
	],
	tri: [
		{ offset: -5 / 12, width: 1 / 6 },
		{ offset: 0, width: 1 / 3 },
		{ offset: 5 / 12, width: 1 / 6 },
	],
};

/** The path stopped short under the arrows at its ends. */
function coveredPath(path: OutlinePath, { startArrow, endArrow, width }: DrawnLine): OutlinePath {
	if (!isOpenPath(path)) return path;
	return shortenPath(path, arrowCover(startArrow, width), arrowCover(endArrow, width));
}

/** The strokes that draw a line along a path: several where it is compound or sketched, and short of its arrows. Widths are points. */
export function lineStrands(
	path: OutlinePath,
	line: DrawnLine,
): { readonly path: OutlinePath; readonly width: number }[] {
	const drawn = sketchPath(coveredPath(path, line), line.sketch);
	return (STRANDS[line.compound] ?? WHOLE).map(({ offset, width }) => ({
		path: parallelPath(drawn, offset * line.width),
		width: width * line.width,
	}));
}
