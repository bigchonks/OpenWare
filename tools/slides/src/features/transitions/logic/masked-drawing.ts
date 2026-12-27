import { crossingLine } from "./crossing-line.ts";
import { cutRectangle } from "./cut-rectangle.ts";
import { delayedShare } from "./delayed-share.ts";
import { noise } from "./noise.ts";
import { type Drawing, type Moment, piece } from "./piece.ts";
import { type Point, polygonPath } from "./polygon-path.ts";
import { rectanglePath } from "./rectangle-path.ts";
import { tilePath } from "./tile-path.ts";

/** The path that the slide after shows in at a moment. */
type Mask = (moment: Moment) => string;

const BARS = 48;
const SLATS = 8;

/** Tiles by their corners, each as large as it takes to leave no gap between them. */
const SQUARE: readonly Point[] = [
	[-1.02, -1.02],
	[1.02, -1.02],
	[1.02, 1.02],
	[-1.02, 1.02],
];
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

/** A stretch of a slide from one side to the other, `start` and `length` as shares of the side it is on. */
function band({ width, height }: Moment, start: number, length: number, isVertical: boolean) {
	return rectanglePath(
		isVertical
			? { left: start * width, top: 0, width: length * width, height }
			: { left: 0, top: start * height, width, height: length * height },
	);
}

function wipe(moment: Moment): string {
	const { width, height, from, share } = moment;
	const line = crossingLine(moment, [-from.x, -from.y], share);
	return polygonPath(cutRectangle([width, height], line, "before"));
}

/** Opens from the middle outwards, or closes from both sides to the middle. */
function split(moment: Moment): string {
	const { share, options } = moment;
	const isVertical = options.has("Vertical Out") || options.has("Vertical In");
	const isOut = options.has("Vertical Out") || options.has("Horizontal Out");
	if (isOut) return band(moment, 0.5 - share / 2, share, isVertical);
	const sides = [0, 1 - share / 2];
	return sides.map((start) => band(moment, start, share / 2, isVertical)).join("");
}

function randomBars(moment: Moment): string {
	const isVertical = moment.options.has("Vertical");
	const bars = Array.from({ length: BARS }, (_, index) =>
		noise(index) < moment.share ? band(moment, index / BARS, 1.02 / BARS, isVertical) : "",
	);
	return bars.join("");
}

function blinds(moment: Moment): string {
	const isVertical = moment.options.has("Vertical");
	const slats = Array.from({ length: SLATS }, (_, index) =>
		band(moment, index / SLATS, (moment.share * 1.02) / SLATS, isVertical),
	);
	return slats.join("");
}

/** Every other square first, then those between them. */
function chequerboard(moment: Moment): string {
	const columns = 8;
	const isAcross = moment.options.has("From Left");
	return tilePath(moment, {
		columns,
		rows: 6,
		corners: SQUARE,
		sizeOf(index, [x, y]) {
			const isSecond = (index + Math.floor(index / columns)) % 2;
			return delayedShare(moment.share, (isSecond + (isAcross ? x : y)) / 2, 2);
		},
	});
}

function dissolve(moment: Moment): string {
	return tilePath(moment, {
		columns: 32,
		rows: 18,
		corners: SQUARE,
		sizeOf: (index) => Number(noise(index) < moment.share),
	});
}

/** Tiles that grow one after another, the last where the slide goes to. */
function glitter(moment: Moment): string {
	const isHexagons = moment.options.has("Hexagons");
	const { x: fromX, y: fromY } = moment.from;
	return tilePath(moment, {
		columns: 20,
		rows: 13,
		corners: isHexagons ? HEXAGON : DIAMOND,
		isStaggered: isHexagons,
		sizeOf(index, [x, y]) {
			const way = 0.5 - (x - 0.5) * fromX - (y - 0.5) * fromY;
			return delayedShare(moment.share, way * 0.7 + noise(index) * 0.3, 3);
		},
	});
}

function honeycomb(moment: Moment): string {
	return tilePath(moment, {
		columns: 9,
		rows: 7,
		corners: HEXAGON,
		isStaggered: true,
		sizeOf(index, [x, y]) {
			const away = Math.hypot(x - 0.5, y - 0.5) / Math.SQRT1_2;
			return delayedShare(moment.share, away * 0.6 + noise(index) * 0.4, 2);
		},
	});
}

/** The corners of the part of a circle about the middle between two angles, in turns from the top clockwise. */
function sector({ width, height }: Moment, start: number, end: number): string {
	const radius = Math.hypot(width, height);
	const steps = 24;
	const rim = Array.from({ length: steps + 1 }, (_, step): Point => {
		const angle = (start + ((end - start) * step) / steps) * 2 * Math.PI;
		return [width / 2 + radius * Math.sin(angle), height / 2 - radius * Math.cos(angle)];
	});
	return polygonPath([[width / 2, height / 2], ...rim]);
}

function clock(moment: Moment): string {
	const { share, options } = moment;
	if (options.has("Wedge")) return sector(moment, -share / 2, share / 2);
	return options.has("Counterclockwise") ? sector(moment, -share, 0) : sector(moment, 0, share);
}

/** The outlines of the shapes that grow from the middle, as large at `size` 1 as covers the slide. */
function growingShape({ width, height, options }: Moment, size: number): string {
	const [x, y] = [width / 2, height / 2];
	const scaled = (corners: readonly Point[]) =>
		polygonPath(corners.map(([across, down]) => [x + across * x * size, y + down * y * size]));
	if (options.has("Diamond")) return scaled(DIAMOND);
	if (options.has("Plus")) {
		const arm = Math.max(0, size * 1.5 - 0.5) / (size || 1);
		return scaled([
			[-arm, -1],
			[arm, -1],
			[arm, -arm],
			[1, -arm],
			[1, arm],
			[arm, arm],
			[arm, 1],
			[-arm, 1],
			[-arm, arm],
			[-1, arm],
			[-1, -arm],
			[-arm, -arm],
		]);
	}
	const radius = Math.hypot(x, y) * size;
	return `M${x - radius} ${y}a${radius} ${radius} 0 1 0 ${2 * radius} 0a${radius} ${radius} 0 1 0 ${-2 * radius} 0Z`;
}

/** The slide after in a shape that grows, or around one that shrinks. */
function shape(moment: Moment) {
	const { share, width, height, options } = moment;
	if (!options.has("In"))
		return [piece("before"), piece("after", { path: growingShape(moment, share) })];
	const whole = rectanglePath({ left: 0, top: 0, width, height });
	const path = whole + growingShape(moment, 1 - share);
	return [piece("before"), piece("after", { path, isHollow: true })];
}

/** Shows the slide after in the path that a mask gives. */
function masked(mask: Mask): Drawing {
	return (moment) => [piece("before"), piece("after", { path: mask(moment) })];
}

/** The honeycomb opens while the slide before comes closer. */
function openHoneycomb(moment: Moment) {
	return [
		piece("before", { transform: `scale(${1 + moment.share * 0.3})` }),
		piece("after", { path: honeycomb(moment) }),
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

const DRAWINGS: Readonly<Record<string, Drawing>> = {
	Wipe: masked(wipe),
	Split: masked(split),
	"Random Bars": masked(randomBars),
	Shape: shape,
	Dissolve: masked(dissolve),
	Chequerboard: masked(chequerboard),
	Blinds: masked(blinds),
	Clock: masked(clock),
	Glitter: masked(glitter),
	Honeycomb: openHoneycomb,
	Ripple: ripple,
};

/** Draws the transition named `name` if it is one that uncovers the slide after in a growing part of the screen. */
export function maskedDrawing(name: string): Drawing | undefined {
	return DRAWINGS[name];
}
