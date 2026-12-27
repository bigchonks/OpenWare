import type { PathPoint } from "./outline-path.ts";
import type { ShapeBox } from "./shape-outline.ts";

/** An adjustment that a handle sets, and the values that the preset takes for it: shares, or degrees for one that is an angle. */
export interface Adjustment {
	readonly name: string;
	readonly least: number;
	readonly most: number;
}

/** An adjustment handle of a preset shape: where it is, from the frame's top-left corner, and what dragging it sets. */
export interface AdjustHandle {
	readonly at: PathPoint;
	/** What its place across follows from, and its place down. */
	readonly across?: Adjustment;
	readonly down?: Adjustment;
	/** What its distance from the middle of the frame follows from. */
	readonly away?: Adjustment;
	/** What its direction from the middle follows from, counted clockwise from `zero` degrees, or from the right. */
	readonly turn?: Adjustment & { readonly zero?: number };
}

/** The adjustment handles of a preset shape, in the order in which it defines its adjustments. */
export type ShapeHandles = (box: ShapeBox) => readonly AdjustHandle[];

/** The largest angle that a file holds, just under a whole turn. */
export const WHOLE_TURN = 360 - 1 / 60_000;

/** An adjustment from 0, or from `least`, to `most`. */
export function upTo(name: string, most: number, least = 0): Adjustment {
	return { name, least, most: Math.max(least, most) };
}

function moved(handles: ShapeHandles, move: (at: PathPoint, box: ShapeBox) => PathPoint) {
	return (box: ShapeBox) => handles(box).map((handle) => ({ ...handle, at: move(handle.at, box) }));
}

/** The handles of a shape turned left to right. */
export function mirroredHandles(handles: ShapeHandles): ShapeHandles {
	return moved(handles, ([x, y], { w }) => [w - x, y]);
}

/** The handles of a shape turned top to bottom. */
export function upendedHandles(handles: ShapeHandles): ShapeHandles {
	return moved(handles, ([x, y], { h }) => [x, h - y]);
}

/** The handles of a shape with across and down exchanged. */
export function transposedHandles(handles: ShapeHandles): ShapeHandles {
	return (box) =>
		handles({ ...box, w: box.h, h: box.w }).map(({ at: [x, y], across, down, ...others }) => ({
			...others,
			at: [y, x],
			...(down && { across: down }),
			...(across && { down: across }),
		}));
}
