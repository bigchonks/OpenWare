import type { PressWrapping } from "@openware/tool-sdk/headless";
import { type Point, turnedPoint } from "../shared/turned-point.ts";
import type { Drawing } from "./drawing.ts";
import { frameBounds } from "./frame-bounds.ts";
import type { LineRoom, Slot } from "./lines.ts";
import { wrapOutline } from "./wrap-outline.ts";
import type { WrapSettings } from "./wrap-settings.ts";

/** An object that text goes round, where it stands. Lengths are points from the page's top-left corner. */
export interface Obstacle extends Pick<WrapSettings, "sides" | "distances"> {
	readonly wrapping: PressWrapping;
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
	/** The outline that text follows, or undefined for the frame. */
	readonly outline: readonly Point[] | undefined;
}

/** A column of text on its page. */
export interface WrapColumn {
	readonly left: number;
	readonly width: number;
}

/** A line, or a row of a table, that needs room. */
interface Asked {
	readonly top: number;
	readonly height: number;
	/** The least width of its first slot. */
	readonly least: number;
}

/** The narrowest part beside an object that takes text: an inch. */
const LEAST_SLOT = 72;

/** How far down room is looked for again beside an outline, whose sides may lean. */
const OUTLINE_STEP = 2;

/** How often room is looked for, more than the tallest object on a page needs. */
const MOST_TRIES = 5000;

const ROUNDING = 0.01;

const WRAPPING: ReadonlySet<PressWrapping> = new Set([
	"square",
	"tight",
	"through",
	"top-and-bottom",
]);

/** Whether text goes round an object. */
export function isObstacle({ wrapping, hidden }: Pick<Drawing, "wrapping" | "hidden">): boolean {
	return WRAPPING.has(wrapping) && !hidden;
}

/** The outline of an object on its page, turned and mirrored as it is drawn. */
function placedOutline(drawing: Drawing, corner: { left: number; top: number }): Point[] {
	const { width, height, rotation, flipH, flipV } = drawing;
	const outline = drawing.wrap.outline ?? wrapOutline(drawing);
	return outline.map(({ x, y }) => {
		const across = (flipH ? 0.5 - x : x - 0.5) * width;
		const down = (flipV ? 0.5 - y : y - 0.5) * height;
		const turned = turnedPoint({ x: across, y: down }, rotation);
		return { x: corner.left + width / 2 + turned.x, y: corner.top + height / 2 + turned.y };
	});
}

/** An object as text goes round it, with its corner at a place on the page. */
export function obstacleAt(drawing: Drawing, corner: { left: number; top: number }): Obstacle {
	const { wrapping, wrap, width, height, rotation } = drawing;
	const { sides, distances } = wrap;
	const followsOutline = wrapping === "tight" || wrapping === "through";
	const outline = followsOutline ? placedOutline(drawing, corner) : undefined;
	const { left, top } = corner;
	const bounds = frameBounds({ left, top, width, height, rotation });
	const [across, down] = [outline?.map(({ x }) => x), outline?.map(({ y }) => y)];
	return {
		...{ wrapping, sides, distances, outline },
		left: across === undefined ? bounds.left : Math.min(...across),
		right: across === undefined ? bounds.left + bounds.width : Math.max(...across),
		top: down === undefined ? bounds.top : Math.min(...down),
		bottom: down === undefined ? bounds.top + bounds.height : Math.max(...down),
	};
}

/** The height that an object keeps text from, with its distances above and below where its style has them. */
function heldHeight({ top, bottom, distances, outline }: Obstacle): Slot {
	if (outline !== undefined) return [top, bottom];
	return [top - distances.top, bottom + distances.bottom];
}

/** Whether an object is beside or on a line, whichever column that is in. */
function meetsLine(obstacle: Obstacle, { top, height }: Pick<Asked, "top" | "height">): boolean {
	const [from, to] = heldHeight(obstacle);
	return from < top + height - ROUNDING && to > top + ROUNDING;
}

/** The crossing of an outline's side with a height, or undefined where it does not cross it. */
function crossingAt(from: Point, to: Point, y: number): number | undefined {
	if (from.y <= y === to.y <= y) return undefined;
	return from.x + ((to.x - from.x) * (y - from.y)) / (to.y - from.y);
}

/** The stretches that an outline covers between two heights with none of its corners between them. */
function coveredBetween(outline: readonly Point[], from: number, to: number): Slot[] {
	const middle = (from + to) / 2;
	const sides = outline
		.flatMap((start, at) => {
			const end = outline[(at + 1) % outline.length] ?? start;
			const x = crossingAt(start, end, middle);
			if (x === undefined) return [];
			const lean = ((end.x - start.x) / (end.y - start.y)) * ((to - from) / 2);
			return [{ x, least: x - Math.abs(lean), most: x + Math.abs(lean) }];
		})
		.sort((one, other) => one.x - other.x);
	return sides.flatMap((side, at) => {
		const other = at % 2 === 0 ? sides[at + 1] : undefined;
		return other === undefined ? [] : [[side.least, other.most] as const];
	});
}

/** Stretches in order, those that meet joined. */
function joinSlots(slots: readonly Slot[]): Slot[] {
	const joined: Slot[] = [];
	for (const [from, to] of [...slots].sort((one, other) => one[0] - other[0])) {
		const last = joined.at(-1);
		if (last !== undefined && from <= last[1])
			joined[joined.length - 1] = [last[0], Math.max(last[1], to)];
		else joined.push([from, to]);
	}
	return joined;
}

/** The stretches of a line that an outline covers. */
function coveredByOutline(outline: readonly Point[], top: number, bottom: number): Slot[] {
	const corners = outline.map(({ y }) => y).filter((y) => y > top && y < bottom);
	const heights = [...new Set([top, ...corners, bottom])].sort((one, other) => one - other);
	return joinSlots(
		heights.slice(1).flatMap((to, at) => coveredBetween(outline, heights[at] ?? to, to)),
	);
}

/** The stretches of a line that an object itself is on. Tight text stays out of the open parts of its outline. */
function coveredSlots(obstacle: Obstacle, { top, height }: Asked): Slot[] {
	const { outline, wrapping, left, right } = obstacle;
	if (outline === undefined) return [[left, right]];
	const covered = coveredByOutline(outline, top, top + height);
	const [first, last] = [covered[0], covered.at(-1)];
	if (wrapping === "through" || first === undefined || last === undefined) return covered;
	return [[first[0], last[1]]];
}

/** The sides of what an object covers that text stays off besides, as it may go on one side alone. */
function closedSides({ sides }: Obstacle, [from, to]: Slot, { left, width }: WrapColumn): Slot[] {
	const isLeftLarger = from - left >= left + width - to;
	const takesLeft = sides === "both" || sides === "left" || (sides === "largest" && isLeftLarger);
	const takesRight =
		sides === "both" || sides === "right" || (sides === "largest" && !isLeftLarger);
	return [
		...(takesLeft ? [] : [[Number.NEGATIVE_INFINITY, from] as const]),
		...(takesRight ? [] : [[to, Number.POSITIVE_INFINITY] as const]),
	];
}

/** The stretches of a line in a column that an object keeps text off. */
function heldSlots(obstacle: Obstacle, asked: Asked, column: WrapColumn): Slot[] {
	const { distances, wrapping } = obstacle;
	const covered = coveredSlots(obstacle, asked).map(
		([from, to]) => [from - distances.left, to + distances.right] as const,
	);
	const [first, last] = [covered[0], covered.at(-1)];
	if (first === undefined || last === undefined) return [];
	const whole: Slot = [first[0], last[1]];
	const isBeside = whole[1] <= column.left || whole[0] >= column.left + column.width;
	if (isBeside) return [];
	if (wrapping === "top-and-bottom") return [[Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY]];
	return [...covered, ...closedSides(obstacle, whole, column)];
}

/** What is left of a column between the stretches that are held, from the column's left edge. */
function freeSlots(held: readonly Slot[], { left, width }: WrapColumn): Slot[] {
	const free: Slot[] = [];
	let from = left;
	for (const [start, end] of joinSlots(held)) {
		if (start > from) free.push([from - left, Math.min(start, left + width) - left]);
		from = Math.max(from, end);
	}
	if (from < left + width) free.push([from - left, width]);
	return free;
}

/** The parts of a line that take text: none narrower than an inch, and the first wide enough for its first word where any line is. */
function usableSlots(free: readonly Slot[], least: number, width: number): readonly Slot[] {
	const wide = free.filter(([from, to]) => to - from >= Math.min(LEAST_SLOT, width) - ROUNDING);
	const needed = Math.min(least, width) - ROUNDING;
	const first = wide.findIndex(([from, to]) => to - from >= needed);
	return first < 0 ? [] : wide.slice(first);
}

/** Where a line that has no room at its place is tried next: below the first of the objects there that ends. */
function nextTop(met: readonly Obstacle[], top: number): number {
	const ends = met.map((obstacle) => {
		const [, end] = heldHeight(obstacle);
		return obstacle.outline === undefined ? end : Math.min(end, top + OUTLINE_STEP);
	});
	return Math.max(top + ROUNDING, Math.min(...ends));
}

/** Whether any object is in the way of text in a column between two heights. */
export function isInTheWay(
	obstacles: readonly Obstacle[],
	column: WrapColumn,
	place: Pick<Asked, "top" | "height">,
): boolean {
	const asked = { ...place, least: 0 };
	return obstacles.some(
		(obstacle) => meetsLine(obstacle, asked) && heldSlots(obstacle, asked, column).length > 0,
	);
}

/** The room that objects leave for a line in a column, at its place or below. */
export function roomAround(
	obstacles: readonly Obstacle[],
	column: WrapColumn,
	asked: Asked,
): LineRoom {
	const { least } = asked;
	let { top } = asked;
	for (let tries = 0; tries < MOST_TRIES; tries += 1) {
		const line = { ...asked, top };
		const met = obstacles.filter((obstacle) => meetsLine(obstacle, line));
		const held = met.flatMap((obstacle) => heldSlots(obstacle, line, column));
		const slots = held.length === 0 ? [[0, column.width] as const] : freeSlots(held, column);
		const usable = held.length === 0 ? slots : usableSlots(slots, least, column.width);
		if (usable.length > 0) return { skip: top - asked.top, slots: usable };
		top = nextTop(met, top);
	}
	return { skip: 0, slots: [[0, column.width]] };
}
