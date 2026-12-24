/** The sizing handles, by the names the spec gives them. */
export type Handle =
	| "top-left"
	| "top"
	| "top-right"
	| "right"
	| "bottom-right"
	| "bottom"
	| "bottom-left"
	| "left";

/** The side of a frame along an axis that a handle moves: where it starts, where it ends, or neither. */
export type Side = -1 | 0 | 1;

export interface Sides {
	readonly across: Side;
	readonly down: Side;
}

function sideOf(names: readonly string[], start: string, end: string): Side {
	if (names.includes(start)) return -1;
	return names.includes(end) ? 1 : 0;
}

/** The sides of a frame that a handle moves. */
export function handleSides(handle: Handle): Sides {
	const names = handle.split("-");
	return { across: sideOf(names, "left", "right"), down: sideOf(names, "top", "bottom") };
}
