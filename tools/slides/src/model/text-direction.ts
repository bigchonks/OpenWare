/** The directions of text whose lines run down the object, or up it. */
const TURNED: ReadonlySet<string> = new Set(["vert", "eaVert", "vert270"]);

/** The direction of text with its letters one above the other, whose lines follow each other to the left. */
const STACKED_LEFTWARDS = "wordArtVertRtl";

/** Whether the lines of text of a direction run down the object, or up it, with its letters turned too. */
export function isTurned(direction: string): boolean {
	return TURNED.has(direction);
}

/** Whether text of a direction has its letters upright, one above the other. */
export function isStacked(direction: string): boolean {
	return direction === "wordArtVert" || direction === STACKED_LEFTWARDS;
}

/** Whether the first line of text of a direction is at the object's right side. */
export function startsAtRight(direction: string): boolean {
	return isTurned(direction) || direction === STACKED_LEFTWARDS;
}
