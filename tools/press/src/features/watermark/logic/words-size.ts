import type { Room } from "./picture-size.ts";

/** How wide and high words are, in sizes of their font. */
interface Measured {
	readonly across: number;
	readonly down: number;
}

/** The largest size of words, in points, that fits the room, level or turned by 45 degrees. */
function fittingSize({ across, down }: Measured, room: Room, isLevel: boolean): number {
	if (isLevel) return Math.min(room.width / across, room.height / down);
	// Turned so, a box is as wide as it is high: its sides together, divided by the root of 2.
	return (Math.min(room.width, room.height) * Math.SQRT2) / (across + down);
}

/** The width and height of words behind the text, in points. */
export function wordsSize(
	{ size, layout }: { readonly size: number | "Auto"; readonly layout: string },
	measured: Measured,
	room: Room,
): Room {
	const points = size === "Auto" ? fittingSize(measured, room, layout === "Horizontal") : size;
	return { width: measured.across * points, height: measured.down * points };
}
