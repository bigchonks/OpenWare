import { commonValue } from "../shared/common-value.ts";
import type { DrawnText } from "./text.ts";

/** What files call the directions of text that the interface offers. */
export const TEXT_DIRECTIONS = {
	horizontal: "horz",
	"rotate-90": "vert",
	"rotate-270": "vert270",
	stacked: "wordArtVert",
} as const;

export type TextDirection = keyof typeof TEXT_DIRECTIONS;

/** Those directions, in the order that menus list them. */
export const DIRECTION_NAMES = Object.keys(TEXT_DIRECTIONS) as TextDirection[];

/** The direction that the texts of objects or cells share, or undefined where they differ or it is one that the interface does not offer. */
export function commonDirection(
	holders: readonly { readonly text: DrawnText | null }[],
): TextDirection | undefined {
	const direction = commonValue(holders.map(({ text }) => text?.direction));
	return DIRECTION_NAMES.find((name) => TEXT_DIRECTIONS[name] === direction);
}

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
