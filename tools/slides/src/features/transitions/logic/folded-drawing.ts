import { crossingLine } from "../../../shared/crossing-line.ts";
import { cutRectangle, type Line } from "../../../shared/cut-rectangle.ts";
import type { Moment } from "../../../shared/mask-outlines.ts";
import { type Point, polygonPath } from "../../../shared/polygon-path.ts";
import { type Drawing, type Piece, piece } from "./piece.ts";
import { rectanglePath } from "./rectangle-path.ts";

/** The corners of a paper that is folded, as shares of the slide: flat, and as it flies away. */
interface Folding {
	readonly flat: readonly Point[];
	readonly folded: readonly Point[];
}

const DART: Folding = {
	flat: [
		[0, 0],
		[1, 0],
		[1, 0.5],
		[1, 1],
		[0, 1],
		[0, 0.5],
	],
	folded: [
		[0.05, 0.2],
		[0.55, 0.4],
		[1, 0.5],
		[0.55, 0.6],
		[0.05, 0.8],
		[0.2, 0.5],
	],
};

const BIRD: Folding = {
	flat: [
		[0, 0],
		[0.5, 0],
		[1, 0],
		[1, 1],
		[0.5, 1],
		[0, 1],
	],
	folded: [
		[0.1, 0.1],
		[0.5, 0.45],
		[0.9, 0.1],
		[0.65, 0.65],
		[0.5, 0.9],
		[0.35, 0.65],
	],
};

/** Which way a transition that is named after a side goes: 1 to the right, -1 to the left. */
function wayOf({ options }: Moment): number {
	return options.has("Right") ? 1 : -1;
}

/** The slide before tips over on one of its lower corners. */
const fallOver: Drawing = (moment) => {
	const way = wayOf(moment);
	const angle = 95 * moment.share ** 2;
	return [
		piece("after"),
		piece("before", {
			transform: `rotate(${way * angle}deg)`,
			origin: way > 0 ? "100% 100%" : "0 100%",
		}),
	];
};

/** The slide before is drawn to both sides like a pair of curtains. */
const curtains: Drawing = ({ share, width, height }) => {
	const curtain = (left: number, origin: string) =>
		piece("before", {
			path: rectanglePath({ left, top: 0, width: width / 2, height }),
			transform: `scaleX(${1 - share}) skewY(${(left === 0 ? -1 : 1) * Math.sin(share * Math.PI) * 6}deg)`,
			origin,
			light: 1 - share * 0.6,
		});
	return [piece("after"), curtain(0, "0 0"), curtain(width / 2, "100% 0")];
};

/** Mirrors on a line, as what is folded over it lies. */
function mirrored({ normal: [x, y], distance }: Line): string {
	const values = [1 - 2 * x * x, -2 * x * y, -2 * x * y, 1 - 2 * y * y];
	return `matrix(${[...values, 2 * distance * x, 2 * distance * y].join(", ")})`;
}

/** The slide before is folded back over a line that crosses it, and shows its back beyond that. */
function peel(moment: Moment, across: Point): Piece[] {
	const size: Point = [moment.width, moment.height];
	const line = crossingLine(moment, across, 1 - moment.share);
	return [
		piece("after"),
		piece("before", { path: polygonPath(cutRectangle(size, line, "before")) }),
		piece("before", {
			path: polygonPath(cutRectangle(size, line, "beyond")),
			transform: mirrored(line),
			origin: "0 0",
			light: 0.6,
		}),
	];
}

/** Half of the slide before turns over like the page of a book, with half of the slide after on its back. */
function turnedPage(moment: Moment): Piece[] {
	const { share, width, height } = moment;
	const way = wayOf(moment);
	const half = (isTurned: boolean) =>
		rectanglePath({
			left: way < 0 === isTurned ? width / 2 : 0,
			top: 0,
			width: width / 2,
			height,
		});
	const turned = (degrees: number) => ({
		transform: `perspective(${width * 2}px) rotateY(${way * degrees}deg)`,
		isOneSided: true,
	});
	return [
		piece("after", { path: half(true) }),
		piece("before", { path: half(false) }),
		piece("before", { path: half(true), light: 1 - share / 2, ...turned(180 * share) }),
		piece("after", { path: half(false), light: 0.5 + share / 2, ...turned(180 * share - 180) }),
	];
}

const pageCurl: Drawing = (moment) =>
	moment.options.has("Double") ? turnedPage(moment) : peel(moment, [-wayOf(moment), 0]);

const peelOff: Drawing = (moment) => peel(moment, [-wayOf(moment), 0.6]);

/** The slide before is folded in the first half, then flies away. */
function foldedAway(moment: Moment, { flat, folded }: Folding): Piece[] {
	const { share, width, height } = moment;
	const way = wayOf(moment);
	const [fold, flight] = [Math.min(1, share * 2), Math.max(0, share * 2 - 1)];
	const corners = flat.map(([x, y], index): Point => {
		const [toX, toY] = folded[index] ?? [x, y];
		const across = x + (toX - x) * fold;
		return [(way > 0 ? across : 1 - across) * width, (y + (toY - y) * fold) * height];
	});
	const [across, up] = [way * flight ** 2 * width * 1.1, -Math.sin(flight * 2) * height * 0.4];
	return [
		piece("after"),
		piece("before", {
			path: polygonPath(corners),
			transform: `translate(${across}px, ${up}px) rotate(${-way * flight * 20}deg) scale(${1 - fold * 0.4})`,
		}),
	];
}

const DRAWINGS: Readonly<Record<string, Drawing>> = {
	"Fall Over": fallOver,
	Curtains: curtains,
	"Peel Off": peelOff,
	"Page Curl": pageCurl,
	Aeroplane: (moment) => foldedAway(moment, DART),
	Origami: (moment) => foldedAway(moment, BIRD),
};

/** Draws the transition named `name` if it is one that folds or draws away the slide before like paper or cloth. */
export function foldedDrawing(name: string): Drawing | undefined {
	return DRAWINGS[name];
}
