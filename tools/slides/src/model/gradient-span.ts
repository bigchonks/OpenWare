import type { Gradient } from "./fill.ts";
import { joined, type Matrix, turned } from "./matrix.ts";
import { mapPath, type OutlinePath, type PathPoint, Pen } from "./outline-path.ts";
import type { Point } from "./turn-point.ts";

/** Where a gradient or an image is drawn: inside of a shape, or over a whole page, whose corners a gradient then reaches at any angle. */
export interface GradientArea {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	readonly isPage: boolean;
	/** How far the shape is turned, in degrees, for fills that do not turn with it. */
	readonly turn?: number;
}

/** The places that a gradient runs between, in the space that a matrix takes to its area. */
export interface GradientSpan {
	readonly matrix: Matrix;
	/** Two points, each with its radius for a gradient that spreads in circles. */
	readonly coords: readonly number[];
}

/** A part of an area that one linear or circular gradient paints: what `path` outlines, or all of it for null. */
export interface GradientPiece {
	readonly path: OutlinePath | null;
	readonly span: GradientSpan;
}

/** The shortest side that a gradient is drawn across. */
const LEAST_SIDE = 0.001;

/** How far the wedges of a rectangular gradient reach into each other, as a share of its area, so that no gap shows between them. */
const OVERLAP = 0.003;

/** How many times as far as its side of the area a wedge goes on, for parts of a shape outside of its frame, such as a callout's tail. */
const BEYOND = 10;

/** The square of one unit that an area is, so that a gradient's angle is one in the area's own proportions. */
function unitSquare({ left, top, width, height }: GradientArea): Matrix {
	return [Math.max(width, LEAST_SIDE), 0, 0, Math.max(height, LEAST_SIDE), left, top];
}

/** The box around a turned shape as the slide sees it, and what takes that box to the shape's own space. */
export function unturnedArea(area: GradientArea): { area: GradientArea; back: Matrix } {
	const { left, top, width, height, turn = 0 } = area;
	const radians = (turn * Math.PI) / 180;
	const [across, down] = [Math.abs(Math.cos(radians)), Math.abs(Math.sin(radians))];
	const [wide, high] = [width * across + height * down, width * down + height * across];
	const [x, y] = [left + width / 2, top + height / 2];
	const box = { ...area, left: x - wide / 2, top: y - high / 2, width: wide, height: high };
	return { area: box, back: turned(-turn, x, y) };
}

/** The matrix that takes the unit square to where a gradient lies. */
function squareOf({ turns }: Gradient, area: GradientArea): Matrix {
	if (turns || !area.turn) return unitSquare(area);
	const { area: box, back } = unturnedArea(area);
	return joined(unitSquare(box), back);
}

/** Where a linear gradient runs over a page, whose proportions its angle does not follow. */
function pageCoords(angle: number, area: GradientArea): number[] {
	const radians = (angle * Math.PI) / 180;
	const [across, down] = [Math.cos(radians), Math.sin(radians)];
	const [x, y] = [area.left + area.width / 2, area.top + area.height / 2];
	const reach = (Math.abs(area.width * across) + Math.abs(area.height * down)) / 2;
	return [x - across * reach, y - down * reach, x + across * reach, y + down * reach];
}

/** Where a linear gradient runs in the unit square: from corner to corner where it is diagonal. */
function squareCoords(angle: number): number[] {
	const radians = (angle * Math.PI) / 180;
	const [across, down] = [Math.cos(radians), Math.sin(radians)];
	const reach = (Math.abs(across) + Math.abs(down)) / 2;
	const [x, y] = [across * reach, down * reach];
	return [0.5 - x, 0.5 - y, 0.5 + x, 0.5 + y];
}

/** How far a circular gradient reaches from its focus in the unit square: to the corner farthest away. */
export function spreadReach({ x, y }: Point): number {
	return Math.hypot(Math.max(Math.abs(x), Math.abs(1 - x)), Math.max(Math.abs(y), Math.abs(1 - y)));
}

/** Where a gradient over an area runs, with one that spreads in rectangles taken for a circular one. */
export function gradientSpan(gradient: Gradient, area: GradientArea): GradientSpan {
	const { angle, focus } = gradient;
	if (angle !== null && area.isPage) {
		return { matrix: [1, 0, 0, 1, 0, 0], coords: pageCoords(angle, area) };
	}
	const matrix = squareOf(gradient, area);
	if (angle !== null) return { matrix, coords: squareCoords(angle) };
	return { matrix, coords: [focus.x, focus.y, 0, focus.x, focus.y, spreadReach(focus)] };
}

function within(share: number): number {
	return Math.min(1, Math.max(0, share));
}

/** A side of the unit square that a rectangular gradient runs to from its focus. */
interface Wedge {
	readonly points: readonly PathPoint[];
	readonly coords: readonly number[];
	/** Whether the focus is away from the side, so that there is something to paint. */
	readonly isOpen: boolean;
}

function wedgesFrom({ x, y }: Point): Wedge[] {
	const beyond = (side: number, focus: number) => focus + (side - focus) * BEYOND;
	const [left, right, top, bottom] = [beyond(0, x), beyond(1, x), beyond(0, y), beyond(1, y)];
	const across = (side: 0 | 1): Wedge => ({
		points: [
			[side === 0 ? left : right, top - OVERLAP],
			[side === 0 ? left : right, bottom + OVERLAP],
			[x, y + OVERLAP],
			[x, y - OVERLAP],
		],
		coords: [x, 0, side, 0],
		isOpen: x !== side,
	});
	const down = (side: 0 | 1): Wedge => ({
		points: [
			[left - OVERLAP, side === 0 ? top : bottom],
			[right + OVERLAP, side === 0 ? top : bottom],
			[x + OVERLAP, y],
			[x - OVERLAP, y],
		],
		coords: [0, y, 0, side],
		isOpen: y !== side,
	});
	return [across(0), across(1), down(0), down(1)].filter(({ isOpen }) => isOpen);
}

/** The parts that paint a gradient over an area: one, or for a gradient that spreads in rectangles one for each side that it runs to. */
export function gradientPieces(gradient: Gradient, area: GradientArea): GradientPiece[] {
	if (gradient.angle !== null || gradient.spread === "circle") {
		return [{ path: null, span: gradientSpan(gradient, area) }];
	}
	const matrix = squareOf(gradient, area);
	const [a, b, c, d, e, f] = matrix;
	const focus = { x: within(gradient.focus.x), y: within(gradient.focus.y) };
	return wedgesFrom(focus).map(({ points, coords }) => ({
		path: mapPath(new Pen().polygon(points).path(), ([x, y]) => [
			a * x + c * y + e,
			b * x + d * y + f,
		]),
		span: { matrix, coords },
	}));
}
