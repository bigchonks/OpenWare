import { type PlaceChange, SIDES_ACROSS, SIDES_DOWN, type TablePlace } from "./table-place.ts";
import { POINTS_PER_CENTIMETRE } from "./units.ts";

/** A length in centimetres with its unit or without, and with a point or a comma. */
const LENGTH = /^\s*([-+]?(?:\d+(?:[.,]\d*)?|[.,]\d+))\s*(?:cm)?\s*$/i;

/** The points that typed centimetres are, or not a number for other text. */
function typedLength(text: string): number {
	const [, written] = LENGTH.exec(text) ?? [];
	return Number.parseFloat((written ?? "").replace(",", ".")) * POINTS_PER_CENTIMETRE;
}

/** The place that a side or a length in the box for the position across gives. */
export function typedAcross(text: string): PlaceChange {
	const horizontal = SIDES_ACROSS.find((side) => side === text);
	if (horizontal !== undefined) return { horizontal, left: undefined };
	return { horizontal: undefined, left: typedLength(text) };
}

/** The place that a side or a length in the box for the position down gives. A side is one of the margins', as a paragraph has none. */
export function typedDown(text: string, isInText: boolean): PlaceChange {
	const verticalAlign = SIDES_DOWN.find((side) => side === text);
	if (verticalAlign === undefined) {
		return { verticalAlign: undefined, vertical: typedLength(text) };
	}
	const side = { verticalAlign, vertical: undefined };
	return isInText ? { ...side, verticalFrom: "margin", moveWithText: undefined } : side;
}

/** The place once it is measured from something else down the page. */
export function typedFromDown(
	verticalFrom: NonNullable<PlaceChange["verticalFrom"]>,
	hasSide: boolean,
): PlaceChange {
	const from = { verticalFrom, moveWithText: undefined };
	if (verticalFrom !== "paragraph" || !hasSide) return from;
	return { ...from, verticalAlign: undefined, vertical: 0 };
}

/** The place once the table goes with the text or stays where it is on the page. */
export function typedMoving(moveWithText: boolean): PlaceChange {
	return { moveWithText, verticalFrom: undefined, verticalAlign: undefined, vertical: undefined };
}

/** All of a place as the command takes it: a side or a length for each way, and what it is measured from down the page rather than whether it moves with the text, which follows from that. */
export function wholePlace(place: TablePlace): PlaceChange {
	const { horizontal, left, vertical, verticalAlign } = place;
	return {
		...place,
		horizontal: horizontal ?? undefined,
		left: left ?? undefined,
		vertical: vertical ?? undefined,
		verticalAlign: verticalAlign ?? undefined,
		moveWithText: undefined,
	};
}
