import type { Border } from "./border.ts";
import { borderParts } from "./border-parts.ts";
import { hexBlend } from "./colour-maths.ts";
import type { Area } from "./pdf-canvas.ts";

type Side = "top" | "bottom" | "left" | "right";

/** The lines at the sides of an area, those left out being none. */
export type Borders = Readonly<Partial<Record<Side, Border | null>>>;

/** The lines from corner to corner of a cell, down and up from left to right. */
export interface Diagonals {
	readonly down: Border | null;
	readonly up: Border | null;
}

/** One line that a border is drawn with, or the shapes that it is made of. */
export interface BorderStroke {
	/** Its SVG path, of the commands M, L, C and Z alone. */
	readonly path: string;
	readonly width: number;
	/** The lengths of its dashes and gaps in turn, none for an unbroken line. */
	readonly dashes: readonly number[];
	/** Its colour as #RRGGBB. */
	readonly colour: string;
	/** Whether its path is filled rather than drawn along. */
	readonly isFilled?: boolean;
}

/** A straight way along an edge, from its outside in. */
interface Edge {
	/** Whether it goes from left to right rather than down. */
	readonly isLevel: boolean;
	readonly from: number;
	readonly to: number;
	/** The widths of the borders that it meets at its start and at its end. */
	readonly meets: readonly [number, number];
	/** Where its outside is, across it, and which way its inside is from there. */
	readonly outside: number;
	readonly inward: 1 | -1;
}

/** The lengths of the dashes and gaps of a line that is not solid, in its widths. */
const DASHES: Readonly<Record<string, readonly number[]>> = {
	dotted: [1, 1],
	dashed: [3, 2],
	dashSmallGap: [3, 1],
	dotDash: [3, 2, 1, 2],
	dotDotDash: [3, 2, 1, 2, 1, 2],
	dashDotStroked: [6, 1, 2, 1],
};

const WAVES = new Set(["wave", "doubleWave"]);

/** How far a line goes on past an end where it meets no other, in points, so that the pieces of one that cells or lines of text share show no gap. */
const OVERLAP = 0.25;

/** The most turns that a wave has along an edge. */
const MOST_TURNS = 2000;

/** How much lighter the lit line of a border in relief is, from 0 to 1. */
const LIT = 0.6;

/** Which of the two lines of a border in relief is lit, by its place from the outside in. */
const LIT_PART: Readonly<Record<string, number>> = {
	threeDEmboss: 0,
	outset: 0,
	threeDEngrave: 2,
	inset: 2,
};

function pathThrough(points: readonly (readonly [number, number])[], isLevel: boolean): string {
	const written = points.map(([along, across]) =>
		isLevel ? `${along} ${across}` : `${across} ${along}`,
	);
	return `M${written.join("L")}`;
}

function wavePath({ isLevel, from, to }: Edge, middle: number, lineWidth: number): string {
	const step = Math.max(lineWidth * 2, (to - from) / MOST_TURNS);
	const count = Math.max(1, Math.ceil((to - from) / step));
	const points = Array.from({ length: count + 1 }, (_, at) => {
		const side = at % 2 === 0 ? -lineWidth : lineWidth;
		return [Math.min(to, from + at * step), middle + side] as const;
	});
	return pathThrough(points, isLevel);
}

function straightPath({ isLevel, from, to }: Omit<Edge, "meets">, across: number): string {
	const ends = [from, to].map((along) => [along, across] as const);
	return pathThrough(ends, isLevel);
}

function dashesOf({ style, lineWidth }: Border): number[] {
	return (DASHES[style] ?? []).map((length) => length * lineWidth);
}

/** An edge as far as the lines at some depth inside its borders go, so that those of a box meet at its corners rather than cross. */
function edgeAt(edge: Edge, depth: number): Edge {
	const [start, end] = edge.meets;
	const inset = (met: number) => (met === 0 ? -OVERLAP : Math.min(depth, met));
	const from = edge.from + inset(start);
	const to = edge.to - inset(end);
	return { ...edge, from, to: Math.max(from, to) };
}

/** The lines that a border along an edge is made of. */
function strokesAlong(edge: Edge, border: Border): BorderStroke[] {
	const { style, lineWidth, colour, isReversed = false } = border;
	const parts = isReversed ? borderParts(style).toReversed() : borderParts(style);
	const litPart = isReversed ? parts.length - 1 - (LIT_PART[style] ?? 0) : LIT_PART[style];
	const isLit = style in LIT_PART;
	let depth = 0;
	return parts.flatMap((part, index) => {
		const width = part * lineWidth;
		const reach = edgeAt(edge, depth);
		const middle = edge.outside + edge.inward * (depth + width / 2);
		depth += width;
		const isGap = index % 2 === 1;
		if (isGap) return [];
		if (WAVES.has(style)) {
			const path = wavePath(reach, middle, lineWidth);
			return [{ path, width: lineWidth, dashes: [], colour }];
		}
		return [
			{
				path: straightPath(reach, middle),
				width,
				dashes: dashesOf(border),
				colour: isLit && litPart === index ? hexBlend("#FFFFFF", colour, LIT) : colour,
			},
		];
	});
}

function widthOf(border: Border | null | undefined): number {
	return border?.width ?? 0;
}

/** The outside of the borders of an area, each of which has its middle on the area's edge. */
function outsideOf({ left, top, width, height }: Area, borders: Borders) {
	return {
		left: left - widthOf(borders.left) / 2,
		right: left + width + widthOf(borders.right) / 2,
		top: top - widthOf(borders.top) / 2,
		bottom: top + height + widthOf(borders.bottom) / 2,
	};
}

/** The shadow that a box throws below it and to its right, as wide as its lines. */
function shadowStrokes(outside: ReturnType<typeof outsideOf>, borders: Borders): BorderStroke[] {
	const { right, bottom } = borders;
	const strokes: BorderStroke[] = [];
	const add = (edge: Omit<Edge, "meets">, { width, colour }: Border) => {
		const path = straightPath(edge, edge.outside + width / 2);
		strokes.push({ path, width, dashes: [], colour });
	};
	if (bottom?.hasShadow) {
		const from = outside.left + bottom.width;
		const to = outside.right + widthOf(right);
		add({ isLevel: true, from, to, outside: outside.bottom, inward: -1 }, bottom);
	}
	if (right?.hasShadow) {
		const from = outside.top + widthOf(borders.top);
		add({ isLevel: false, from, to: outside.bottom, outside: outside.right, inward: -1 }, right);
	}
	return strokes;
}

/** The lines that borders are drawn with. The middle of each border is on the area's edge, and it reaches to the outside of the others. */
export function borderStrokes(area: Area, borders: Borders): BorderStroke[] {
	const outside = outsideOf(area, borders);
	const across = {
		isLevel: true,
		from: outside.left,
		to: outside.right,
		meets: [widthOf(borders.left), widthOf(borders.right)],
	} as const;
	const down = {
		isLevel: false,
		from: outside.top,
		to: outside.bottom,
		meets: [widthOf(borders.top), widthOf(borders.bottom)],
	} as const;
	const edges: Readonly<Record<Side, Edge>> = {
		top: { ...across, outside: outside.top, inward: 1 },
		bottom: { ...across, outside: outside.bottom, inward: -1 },
		left: { ...down, outside: outside.left, inward: 1 },
		right: { ...down, outside: outside.right, inward: -1 },
	};
	const sides = ["top", "bottom", "left", "right"] as const;
	const strokes = sides.flatMap((side) => {
		const border = borders[side];
		return border ? strokesAlong(edges[side], border) : [];
	});
	return [...shadowStrokes(outside, borders), ...strokes];
}

/** The lines from corner to corner of an area, each drawn as one line whatever its style. */
export function diagonalStrokes(area: Area, { down, up }: Diagonals): BorderStroke[] {
	const { left, top, width, height } = area;
	const bottom = top + height;
	const lines = [
		{ border: down, from: top, to: bottom },
		{ border: up, from: bottom, to: top },
	];
	return lines.flatMap(({ border, from, to }) => {
		if (border === null) return [];
		const path = `M${left} ${from}L${left + width} ${to}`;
		return [{ path, width: border.lineWidth, dashes: dashesOf(border), colour: border.colour }];
	});
}
