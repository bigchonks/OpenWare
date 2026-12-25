import { type PathPoint, Pen } from "./outline-path.ts";
import { type ShapeBox, type ShapeDrawing, whole } from "./shape-outline.ts";

interface Corner {
	/** How far along each side the corner reaches. */
	readonly size: number;
	/** Rounded, cut off straight, or cut out by a circle about the corner. */
	readonly kind: "round" | "snip" | "scoop";
}

/** The corners of a rectangle clockwise from the top left: where each is, and the ways its sides come in and go out. */
const CORNERS: readonly { at: PathPoint; into: PathPoint; out: PathPoint }[] = [
	{ at: [0, 0], into: [0, -1], out: [1, 0] },
	{ at: [1, 0], into: [1, 0], out: [0, 1] },
	{ at: [1, 1], into: [0, 1], out: [-1, 0] },
	{ at: [0, 1], into: [-1, 0], out: [0, -1] },
];

const SQUARE: Corner = { size: 0, kind: "snip" };

/** The usual share of the shorter side that a corner takes. */
export const USUAL_CORNER = 0.16667;

export function round(size: number): Corner {
	return { size, kind: "round" };
}

function drawCorner(pen: Pen, { size, kind }: Corner, index: number): void {
	const turn = 180 + index * 90;
	if (kind === "round") pen.arc(size, size, turn, 90);
	if (kind === "scoop") pen.arc(size, size, turn - 90, -90);
}

/** A rectangle with its own corner at each place, clockwise from the top left. `tails` are points that stand out of the side after each corner. */
export function corneredPen(
	{ w, h }: Pick<ShapeBox, "w" | "h">,
	corners: readonly Corner[],
	tails: readonly (readonly PathPoint[])[] = [],
): Pen {
	const pen = new Pen();
	for (const [index, { at, into, out }] of CORNERS.entries()) {
		const corner = corners[index] ?? SQUARE;
		const [x, y] = [at[0] * w, at[1] * h];
		const start: PathPoint = [x - into[0] * corner.size, y - into[1] * corner.size];
		if (index === 0) pen.move(...start);
		else pen.line(start);
		drawCorner(pen, corner, index);
		pen.line([x + out[0] * corner.size, y + out[1] * corner.size], ...(tails[index] ?? []));
	}
	return pen.close();
}

/** A rectangle whose corners, clockwise from the top left, depend on its size and adjustments. */
function cornered(corners: (box: ShapeBox) => readonly Corner[]): ShapeDrawing {
	return (box) => [whole(corneredPen(box, corners(box)))];
}

/** The size of a corner that an adjustment gives as a share of the shorter side. */
function cornerSize({ s, share }: ShapeBox, name: string, usual = USUAL_CORNER): number {
	return s * share(name, usual, 0.5);
}

/** A rectangle with four like corners. */
export function likeCorners(kind: Corner["kind"], usual = USUAL_CORNER): ShapeDrawing {
	return cornered((box) => Array(4).fill({ kind, size: cornerSize(box, "adj", usual) }));
}

/** A rectangle with two pairs of like corners, each pair with its own adjustment: the top and the bottom ones, or those across from each other. */
function pairedCorners(
	kind: Corner["kind"],
	pairs: "sides" | "diagonals",
	[first, second]: readonly [number, number],
): ShapeDrawing {
	return cornered((box) => {
		const one = { kind, size: cornerSize(box, "adj1", first) };
		const other = { kind, size: cornerSize(box, "adj2", second) };
		return pairs === "sides" ? [one, one, other, other] : [one, other, one, other];
	});
}

/** A rectangle whose top right corner alone is not square. */
function oneCorner(kind: Corner["kind"]): ShapeDrawing {
	return cornered((box) => [SQUARE, { kind, size: cornerSize(box, "adj") }]);
}

/** The rectangles of the gallery, by their a:prstGeom names. */
export const RECTANGLES = {
	rect: cornered(() => []),
	roundRect: likeCorners("round"),
	snip1Rect: oneCorner("snip"),
	snip2SameRect: pairedCorners("snip", "sides", [USUAL_CORNER, 0]),
	snip2DiagRect: pairedCorners("snip", "diagonals", [0, USUAL_CORNER]),
	snipRoundRect: cornered((box) => [
		round(cornerSize(box, "adj1")),
		{ kind: "snip", size: cornerSize(box, "adj2") },
	]),
	round1Rect: oneCorner("round"),
	round2SameRect: pairedCorners("round", "sides", [USUAL_CORNER, 0]),
	round2DiagRect: pairedCorners("round", "diagonals", [USUAL_CORNER, 0]),
} satisfies Record<string, ShapeDrawing>;
