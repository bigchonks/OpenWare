/** The longest time between two taps that count together, in milliseconds. */
const MOST_BETWEEN = 400;

/** How far apart two taps that count together may be, in CSS pixels. */
const MOST_APART = 24;

interface Touched {
	readonly x: number;
	readonly y: number;
	readonly time: number;
}

/** A tap, and which one in a row it is. */
export interface Tap extends Touched {
	readonly count: number;
}

/** A tap after the one before it, with which it counts as two or three where they come close together. */
export function nextTap(before: Tap | undefined, touched: Touched): Tap {
	if (before === undefined) return { ...touched, count: 1 };
	const isSoon = touched.time - before.time <= MOST_BETWEEN;
	const isNear = Math.hypot(touched.x - before.x, touched.y - before.y) <= MOST_APART;
	return { ...touched, count: isSoon && isNear ? before.count + 1 : 1 };
}
