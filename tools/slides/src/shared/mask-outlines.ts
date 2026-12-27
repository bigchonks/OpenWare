import { crossingLine } from "./crossing-line.ts";
import { cutRectangle } from "./cut-rectangle.ts";
import { delayedShare } from "./delayed-share.ts";
import { noise } from "./noise.ts";
import type { Point } from "./polygon-path.ts";
import { tileOutlines } from "./tile-outlines.ts";

/** A moment of a transition, or of an effect that uncovers an object. */
export interface Moment {
	/** How far it has come, from 0 to 1. */
	readonly share: number;
	/** The size of what it shows, in pixels. */
	readonly width: number;
	readonly height: number;
	readonly options: ReadonlySet<string>;
	/** Where what it shows comes from: -1 or 1 across for left or right, and down for top or bottom. */
	readonly from: { readonly x: number; readonly y: number };
}

/** The part that shows at a moment: what lies in one of the outlines, or for a hollow one between them. */
export interface MaskOutlines {
	readonly outlines: readonly (readonly Point[])[];
	readonly isHollow: boolean;
}

type Mask = (moment: Moment) => (readonly Point[])[];

const BARS = 48;
const SLATS = 8;
const STEPS = 16;

/** Tiles by their corners, each as large as it takes to leave no gap between them. */
const SQUARE: readonly Point[] = [
	[-1.02, -1.02],
	[1.02, -1.02],
	[1.02, 1.02],
	[-1.02, 1.02],
];

/** The shapes that grow from the middle, by their corners, as large as covers the whole. */
const DIAMOND: readonly Point[] = [
	[0, -2.05],
	[2.05, 0],
	[0, 2.05],
	[-2.05, 0],
];
const CIRCLE: readonly Point[] = Array.from({ length: 72 }, (_, step) => {
	const angle = (step / 72) * 2 * Math.PI;
	return [1.43 * Math.sin(angle), -1.43 * Math.cos(angle)];
});

/** A stretch from one side to the other, `start` and `length` as shares of the side it is on. */
function band({ width, height, options }: Moment, start: number, length: number): Point[] {
	const isVertical = ["Vertical", "Vertical In", "Vertical Out"].some((each) => options.has(each));
	const [left, right] = isVertical ? [start * width, (start + length) * width] : [0, width];
	const [top, bottom] = isVertical ? [0, height] : [start * height, (start + length) * height];
	return [
		[left, top],
		[right, top],
		[right, bottom],
		[left, bottom],
	];
}

function wipe(moment: Moment): Point[][] {
	const { width, height, from, share } = moment;
	const line = crossingLine(moment, [-from.x, -from.y], share);
	return [cutRectangle([width, height], line, "before")];
}

/** Opens from the middle outwards, or closes from both sides to the middle. */
function split(moment: Moment): Point[][] {
	const { share, options } = moment;
	const isOut = options.has("Vertical Out") || options.has("Horizontal Out");
	if (isOut) return [band(moment, 0.5 - share / 2, share)];
	return [0, 1 - share / 2].map((start) => band(moment, start, share / 2));
}

function randomBars(moment: Moment): Point[][] {
	return Array.from({ length: BARS }, (_, index) => index)
		.filter((index) => noise(index) < moment.share)
		.map((index) => band(moment, index / BARS, 1.02 / BARS));
}

function blinds(moment: Moment): Point[][] {
	return Array.from({ length: SLATS }, (_, index) =>
		band(moment, index / SLATS, (moment.share * 1.02) / SLATS),
	);
}

/** Every other square first, then those between them. */
function chequerboard(moment: Moment): Point[][] {
	const columns = 8;
	const isAcross = moment.options.has("From Left");
	return tileOutlines(moment, {
		columns,
		rows: 6,
		corners: SQUARE,
		sizeOf(index, [x, y]) {
			const isSecond = (index + Math.floor(index / columns)) % 2;
			return delayedShare(moment.share, (isSecond + (isAcross ? x : y)) / 2, 2);
		},
	});
}

function dissolve(moment: Moment): Point[][] {
	return tileOutlines(moment, {
		columns: 32,
		rows: 18,
		corners: SQUARE,
		sizeOf: (index) => Number(noise(index) < moment.share),
	});
}

/** Squares that show one after another from a corner to the one across, as stairs. */
function strips(moment: Moment): Point[][] {
	const { x: fromX, y: fromY } = moment.from;
	return tileOutlines(moment, {
		columns: STEPS,
		rows: STEPS,
		corners: SQUARE,
		sizeOf(_, [x, y]) {
			const way = 0.5 - ((x - 0.5) * fromX + (y - 0.5) * fromY) / 2;
			return Number(way < moment.share);
		},
	});
}

/** The corners of the part of a circle about the middle between two angles, in turns from the top clockwise. */
function sector({ width, height }: Moment, start: number, end: number): Point[] {
	const radius = Math.hypot(width, height);
	const steps = 24;
	const rim = Array.from({ length: steps + 1 }, (_, step): Point => {
		const angle = (start + ((end - start) * step) / steps) * 2 * Math.PI;
		return [width / 2 + radius * Math.sin(angle), height / 2 - radius * Math.cos(angle)];
	});
	return [[width / 2, height / 2], ...rim];
}

/** How many hands go around, by the option that tells. */
const SPOKES: Readonly<Record<string, number>> = {
	"2 Spokes": 2,
	"3 Spokes": 3,
	"4 Spokes": 4,
	"8 Spokes": 8,
};

function clock(moment: Moment): Point[][] {
	const { share, options } = moment;
	if (options.has("Wedge")) return [sector(moment, -share / 2, share / 2)];
	if (options.has("Counterclockwise")) return [sector(moment, -share, 0)];
	const spokes = SPOKES[[...options].find((option) => option in SPOKES) ?? ""] ?? 1;
	return Array.from({ length: spokes }, (_, spoke) =>
		sector(moment, spoke / spokes, (spoke + share) / spokes),
	);
}

/** The corners of a plus, whose arms are as wide as a share of it. */
function plusCorners(arm: number): Point[] {
	return [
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
	];
}

/** The outline of the shape that grows from the middle, as large at `size` 1 as covers the whole. */
function growingShape({ width, height, options }: Moment, size: number): Point[] {
	const [x, y] = [width / 2, height / 2];
	const scaled = (corners: readonly Point[], [across, down] = [x, y]) =>
		corners.map((corner): Point => [x + corner[0] * across * size, y + corner[1] * down * size]);
	if (options.has("Diamond")) return scaled(DIAMOND);
	if (options.has("Box")) return scaled(SQUARE);
	if (options.has("Plus")) return scaled(plusCorners(Math.max(0, size * 1.5 - 0.5) / (size || 1)));
	const radius = Math.hypot(x, y) / Math.SQRT2;
	return scaled(CIRCLE, [radius, radius]);
}

/** A shape that grows, or what lies around one that shrinks. */
function shape(moment: Moment): MaskOutlines {
	const { share, width, height, options } = moment;
	if (!options.has("In")) return { outlines: [growingShape(moment, share)], isHollow: false };
	const whole: Point[] = [
		[0, 0],
		[width, 0],
		[width, height],
		[0, height],
	];
	return { outlines: [whole, growingShape(moment, 1 - share)], isHollow: true };
}

const MASKS: Readonly<Record<string, Mask>> = {
	Wipe: wipe,
	Split: split,
	"Random Bars": randomBars,
	Dissolve: dissolve,
	Chequerboard: chequerboard,
	Blinds: blinds,
	Clock: clock,
	Strips: strips,
};

/** What the mask named `name` shows at a moment, or undefined where there is no mask of that name. */
export function maskOutlines(name: string, moment: Moment): MaskOutlines | undefined {
	if (name === "Shape") return shape(moment);
	const outlines = Object.hasOwn(MASKS, name) ? MASKS[name]?.(moment) : undefined;
	return outlines && { outlines, isHollow: false };
}
