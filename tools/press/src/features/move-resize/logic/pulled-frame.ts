import { type TurnedFrame, turnedPoint } from "../../../shared/turned-point.ts";
import type { PulledSide } from "./handle-pull.ts";

interface Pulling {
	readonly across: PulledSide;
	readonly down: PulledSide;
	/** The side the handle is on: -1 for left or top, 1 for right or bottom, and 0 for neither. */
	readonly side: { readonly x: number; readonly y: number };
	readonly fromCentre: boolean;
}

/** A frame with other sides, and which ways it was mirrored on the way there. */
export interface PulledFrame extends TurnedFrame {
	readonly flipsH: boolean;
	readonly flipsV: boolean;
}

/** The shortest that a pull makes a side, in points, so that it can still be seen and pulled back. */
const LEAST = 1;

/** The length of a side once it is pulled, below 0 where that mirrors it. */
function newLength(own: number, { length, ratio }: PulledSide): number {
	const wanted = own === 0 ? length : own * ratio;
	const least = Math.min(own, LEAST);
	if (Math.abs(wanted) >= least) return wanted;
	return wanted < 0 ? -least : least;
}

/** The frame of an object as a handle pulls its sides. The other end stays where it is, or the middle does. */
export function pulledFrame(
	{ left, top, width, height, rotation }: TurnedFrame,
	{ across, down, side, fromCentre }: Pulling,
): PulledFrame {
	const pulled = { x: newLength(width, across), y: newLength(height, down) };
	const middle = fromCentre
		? { x: 0, y: 0 }
		: { x: (side.x * (pulled.x - width)) / 2, y: (side.y * (pulled.y - height)) / 2 };
	const moved = turnedPoint(middle, rotation);
	const size = { width: Math.abs(pulled.x), height: Math.abs(pulled.y) };
	return {
		left: left + moved.x + (width - size.width) / 2,
		top: top + moved.y + (height - size.height) / 2,
		...size,
		rotation,
		flipsH: pulled.x < 0,
		flipsV: pulled.y < 0,
	};
}
