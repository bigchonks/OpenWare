import { delayedShare } from "../../../shared/delayed-share.ts";
import { type Moment, maskOutlines } from "../../../shared/mask-outlines.ts";
import { noise } from "../../../shared/noise.ts";
import { type Point, polygonPath } from "../../../shared/polygon-path.ts";
import { tileOutlines } from "../../../shared/tile-outlines.ts";
import { type Drawing, type PieceLook, piece } from "./piece.ts";

/** Tiles by their corners, each as large as it takes to leave no gap between them. */
const DIAMOND: readonly Point[] = [
	[0, -2.05],
	[2.05, 0],
	[0, 2.05],
	[-2.05, 0],
];
const HEXAGON: readonly Point[] = [
	[0, -1.55],
	[1.1, -0.75],
	[1.1, 0.75],
	[0, 1.55],
	[-1.1, 0.75],
	[-1.1, -0.75],
];

/** The path of all of some outlines. */
function pathOf(outlines: readonly (readonly Point[])[]): string {
	return outlines.map(polygonPath).join("");
}

/** Tiles that grow one after another, the last where the slide goes to. */
function glitter(moment: Moment) {
	const isHexagons = moment.options.has("Hexagons");
	const { x: fromX, y: fromY } = moment.from;
	const outlines = tileOutlines(moment, {
		columns: 20,
		rows: 13,
		corners: isHexagons ? HEXAGON : DIAMOND,
		isStaggered: isHexagons,
		sizeOf(index, [x, y]) {
			const way = 0.5 - (x - 0.5) * fromX - (y - 0.5) * fromY;
			return delayedShare(moment.share, way * 0.7 + noise(index) * 0.3, 3);
		},
	});
	return [piece("before"), piece("after", { path: pathOf(outlines) })];
}

/** The honeycomb opens while the slide before comes closer. */
function honeycomb(moment: Moment) {
	const outlines = tileOutlines(moment, {
		columns: 9,
		rows: 7,
		corners: HEXAGON,
		isStaggered: true,
		sizeOf(index, [x, y]) {
			const away = Math.hypot(x - 0.5, y - 0.5) / Math.SQRT1_2;
			return delayedShare(moment.share, away * 0.6 + noise(index) * 0.4, 2);
		},
	});
	return [
		piece("before", { transform: `scale(${1 + moment.share * 0.3})` }),
		piece("after", { path: pathOf(outlines) }),
	];
}

/** A circle grows from the middle or a corner, waving the slide after as it goes. */
function ripple({ share, width, height, from }: Moment) {
	const [x, y] = [((from.x + 1) / 2) * width, ((from.y + 1) / 2) * height];
	const radius = Math.hypot(width, height) * share;
	const wave = Math.sin(share * 5 * Math.PI) * (1 - share) * 0.06;
	const path = `M${x - radius} ${y}a${radius} ${radius} 0 1 0 ${2 * radius} 0a${radius} ${radius} 0 1 0 ${-2 * radius} 0Z`;
	return [
		piece("before", { transform: `scale(${1 - wave})`, origin: `${x}px ${y}px` }),
		piece("after", { path, transform: `scale(${1 + wave})`, origin: `${x}px ${y}px` }),
	];
}

/** The part of the slide after that the mask named `name` shows. */
function maskLook(name: string, moment: Moment): PieceLook {
	const mask = maskOutlines(name, moment);
	return { path: pathOf(mask?.outlines ?? []), isHollow: mask?.isHollow ?? false };
}

/** Shows the slide after in the outlines that a mask gives. */
function masked(name: string): Drawing {
	return (moment) => [piece("before"), piece("after", maskLook(name, moment))];
}

const DRAWINGS: Readonly<Record<string, Drawing>> = {
	Wipe: masked("Wipe"),
	Split: masked("Split"),
	"Random Bars": masked("Random Bars"),
	Shape: masked("Shape"),
	Dissolve: masked("Dissolve"),
	Chequerboard: masked("Chequerboard"),
	Blinds: masked("Blinds"),
	Clock: masked("Clock"),
	Glitter: glitter,
	Honeycomb: honeycomb,
	Ripple: ripple,
};

/** Draws the transition named `name` if it is one that uncovers the slide after in a growing part of the screen. */
export function maskedDrawing(name: string): Drawing | undefined {
	return DRAWINGS[name];
}
