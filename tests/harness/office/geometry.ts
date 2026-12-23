import { expect } from "vitest";
import { EMU_PER_POINT } from "./package.ts";
import { expectNear } from "./session.ts";
import { find, numberAt, type XmlElement } from "./xml.ts";

// Places and outlines of drawn shapes: frames and the connection points at their sides, the points
// of a saved custom geometry on the slide or page, and a preset's adjustment values.

/** What lengths may be off by unless a test says otherwise, in points. */
const LENGTH = 0.1;

export interface Frame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

export type Point = readonly [number, number];

/** The smallest frame holding `points`. */
export function boundsOf(points: readonly Point[]): Frame {
	const xs = points.map(([x]) => x);
	const ys = points.map(([, y]) => y);
	const [left, top] = [Math.min(...xs), Math.min(...ys)];
	return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

/** The centre of a frame. */
export function centre(frame: Frame): Point {
	return [frame.left + frame.width / 2, frame.top + frame.height / 2];
}

/** The right side's middle, the connection point of a rectangle or oval there. */
export function rightPoint(frame: Frame): Point {
	return [frame.left + frame.width, frame.top + frame.height / 2];
}

/** The left side's middle, the connection point of a rectangle or oval there. */
export function leftPoint(frame: Frame): Point {
	return [frame.left, frame.top + frame.height / 2];
}

/** The top side's middle, the connection point of a rectangle or oval there. */
export function topPoint(frame: Frame): Point {
	return [frame.left + frame.width / 2, frame.top];
}

/** The bottom side's middle, the connection point of a rectangle or oval there. */
export function bottomPoint(frame: Frame): Point {
	return [frame.left + frame.width / 2, frame.top + frame.height];
}

/** Expects a point, of the state or a saved path, at `expected` within `tolerance`, 0.1 pt unless given. */
export function expectPoint(
	actual: { readonly x: number; readonly y: number } | Point | undefined,
	expected: Point,
	label: string,
	tolerance: number = LENGTH,
): void {
	const [x, y] = actual === undefined ? [] : "x" in actual ? [actual.x, actual.y] : actual;
	expectNear(x, expected[0], tolerance, `${label}'s x`);
	expectNear(y, expected[1], tolerance, `${label}'s y`);
}

/** Expects `actual` to hold exactly the points of `expected`, in any order, each within 0.1 pt. */
export function expectSamePoints(actual: readonly Point[], expected: readonly Point[]): void {
	const sorted = (points: readonly Point[]) =>
		[...points].sort(([ax, ay], [bx, by]) => ax - bx || ay - by);
	const [found, wanted] = [sorted(actual), sorted(expected)];
	expect(found.length, `points ${JSON.stringify(found)}`).toBe(wanted.length);
	wanted.forEach((point, index) => {
		expectPoint(found[index], point, `point ${index + 1} of ${JSON.stringify(found)}`);
	});
}

// Saved custom geometry

/** One subpath of a custom geometry: where it starts and each segment's end (its vertices), its outline flattened, and whether it is closed. */
export interface Subpath {
	readonly vertices: Point[];
	readonly outline: Point[];
	/** The segments' element names in order, such as a:lnTo and a:cubicBezTo. */
	readonly segments: string[];
	closed: boolean;
	/** False for a path with fill="none", which only draws its outline. */
	readonly filled: boolean;
}

const STEPS = 24;

function bezier(points: readonly Point[], t: number): Point {
	let layer = [...points];
	while (layer.length > 1) {
		layer = layer.slice(1).map((point, index) => {
			const before = layer[index] ?? point;
			return [before[0] + (point[0] - before[0]) * t, before[1] + (point[1] - before[1]) * t];
		});
	}
	return layer[0] ?? [Number.NaN, Number.NaN];
}

/** The points of an a:arcTo from `from`, in the path's own units, its angles as DrawingML gives them (60,000ths of a degree, clockwise). */
function arc(from: Point, element: XmlElement): Point[] {
	const [wR, hR] = [numberAt(element, "wR") ?? 0, numberAt(element, "hR") ?? 0];
	const start = ((numberAt(element, "stAng") ?? 0) / 60_000) * (Math.PI / 180);
	const swing = ((numberAt(element, "swAng") ?? 0) / 60_000) * (Math.PI / 180);
	const parametric = (angle: number) => Math.atan2(wR * Math.sin(angle), hR * Math.cos(angle));
	const t0 = parametric(start);
	const centre: Point = [from[0] - wR * Math.cos(t0), from[1] - hR * Math.sin(t0)];
	return Array.from({ length: STEPS }, (_, step) => {
		const t = parametric(start + (swing * (step + 1)) / STEPS);
		return [centre[0] + wR * Math.cos(t), centre[1] + hR * Math.sin(t)] as Point;
	});
}

function pointsOf(element: XmlElement, place: (x: number, y: number) => Point): Point[] {
	return element.children
		.filter((child) => child.name === "a:pt")
		.map((pt) => place(numberAt(pt, "x") ?? Number.NaN, numberAt(pt, "y") ?? Number.NaN));
}

/** Adds one path element's segment to the subpath being read, in the path's own units. */
function addSegment(current: Subpath, child: XmlElement): void {
	const last = current.outline.at(-1) ?? [0, 0];
	const own = (x: number, y: number): Point => [x, y];
	if (child.name === "a:close") {
		current.closed = true;
		return;
	}
	const points = child.name === "a:arcTo" ? arc(last, child) : pointsOf(child, own);
	const end = points.at(-1);
	if (end === undefined) return;
	current.segments.push(child.name);
	current.vertices.push(end);
	if (child.name === "a:cubicBezTo" || child.name === "a:quadBezTo") {
		const curve = [last, ...points];
		for (let step = 1; step <= STEPS; step++) current.outline.push(bezier(curve, step / STEPS));
	} else current.outline.push(...points);
}

/** The subpaths of the a:custGeom that a shape's properties (p:spPr, wps:spPr) hold, with their points where the shape's `frame` puts them, in points; empty without one. */
export function customPathsIn(properties: XmlElement | undefined, frame: Frame): Subpath[] {
	const paths = find(properties, "a:custGeom/a:pathLst")?.children ?? [];
	return paths.flatMap((path) => {
		const [w, h] = [numberAt(path, "w"), numberAt(path, "h")];
		const scaleX = w ? frame.width / w : 1 / EMU_PER_POINT;
		const scaleY = h ? frame.height / h : 1 / EMU_PER_POINT;
		const place = ([x, y]: Point): Point => [frame.left + x * scaleX, frame.top + y * scaleY];
		const filled = path.attributes.fill !== "none";
		const subpaths: Subpath[] = [];
		for (const child of path.children) {
			if (child.name === "a:moveTo") {
				const start = pointsOf(child, (x, y) => [x, y])[0] ?? [Number.NaN, Number.NaN];
				subpaths.push({ vertices: [start], outline: [start], segments: [], closed: false, filled });
				continue;
			}
			const current = subpaths.at(-1);
			if (current !== undefined) addSegment(current, child);
		}
		return subpaths.map((subpath) => ({
			...subpath,
			vertices: subpath.vertices.map(place),
			outline: subpath.outline.map(place),
		}));
	});
}

/** A subpath's distinct vertices: without a last one that repeats the first, as a path closed by a line back to its start has. */
export function corners(subpath: Subpath): Point[] {
	const [first] = subpath.vertices;
	const last = subpath.vertices.at(-1);
	const repeats =
		subpath.vertices.length > 1 &&
		first !== undefined &&
		last !== undefined &&
		Math.abs(first[0] - last[0]) <= LENGTH &&
		Math.abs(first[1] - last[1]) <= LENGTH;
	return repeats ? subpath.vertices.slice(0, -1) : subpath.vertices;
}

/** The value of a preset's adjustment, such as adj of roundRect, from the a:avLst of a shape's properties (a:gd fmla "val 25000"), or undefined when it has none. */
export function adjustmentIn(properties: XmlElement | undefined, name: string): number | undefined {
	const guide = find(properties, "a:prstGeom/a:avLst")?.children.find(
		(each) => each.attributes.name === name,
	);
	const value = /^val\s+(-?\d+(?:\.\d+)?)$/.exec(guide?.attributes.fmla?.trim() ?? "")?.[1];
	return value === undefined ? undefined : Number(value);
}
