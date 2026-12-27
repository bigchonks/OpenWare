import { t } from "../text.ts";
import { changeProperties } from "./change-paragraphs.ts";
import type { AxisPosition } from "./drawing.ts";
import type { TableTarget } from "./edit-table.ts";
import type { Change } from "./edit-text.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { keepingSelection } from "./size-table.ts";
import { currentLayout } from "./state.ts";
import { readTableFloat, type TableFloat, withTableFloat } from "./table-float.ts";
import { given, type SettingsChange } from "./table-settings.ts";
import { element, findChild } from "./xml.ts";

export const SIDES_ACROSS = ["left", "centre", "right", "inside", "outside"] as const;
export const SIDES_DOWN = ["top", "centre", "bottom", "inside", "outside"] as const;
export const FROM_ACROSS = ["margin", "page", "column"] as const;
export const FROM_DOWN = ["margin", "page", "paragraph"] as const;

/** Where a table stands that text goes round, as the Table Positioning dialog sets it. Lengths are points. */
export interface TablePlace {
	/** The side it is at, or null where `left` tells how far across it is. */
	readonly horizontal: (typeof SIDES_ACROSS)[number] | null;
	readonly left: number | null;
	readonly horizontalFrom: (typeof FROM_ACROSS)[number];
	/** How far down it is, or null where `verticalAlign` tells the side it is at. */
	readonly vertical: number | null;
	readonly verticalAlign: (typeof SIDES_DOWN)[number] | null;
	readonly verticalFrom: (typeof FROM_DOWN)[number];
	readonly fromTop: number;
	readonly fromBottom: number;
	readonly fromLeft: number;
	readonly fromRight: number;
	/** Whether it goes with its paragraph, which it does where its place down the page is measured from that. */
	readonly moveWithText: boolean;
	readonly allowOverlap: boolean;
}

export type PlaceChange = SettingsChange<TablePlace>;

/** The place of a table that text did not go round before. */
const USUAL: TablePlace = {
	horizontal: "left",
	left: null,
	horizontalFrom: "column",
	vertical: 0,
	verticalAlign: null,
	verticalFrom: "paragraph",
	fromTop: 0,
	fromBottom: 0,
	fromLeft: 9,
	fromRight: 9,
	moveWithText: true,
	allowOverlap: true,
};

const OVERLAP = "w:tblOverlap";

/** The least that a place is off for it to be more than a file's way to write 0, in points. */
const LEAST_OFFSET = 0.06;

/** The one of some sides that a file gives, or undefined where it gives none of them. */
function sideOf<Side extends string>(
	sides: readonly Side[],
	{ align }: AxisPosition,
): Side | undefined {
	const name = align === "center" ? "centre" : align;
	return sides.find((each) => each === name);
}

function offsetOf({ offset }: AxisPosition): number {
	return Math.abs(offset) < LEAST_OFFSET ? 0 : offset;
}

/** Where the table stands, or would stand once text goes round it. */
function readPlace({ table }: TableTarget): TablePlace {
	const float = readTableFloat(table);
	if (float === undefined) return USUAL;
	const { horizontal, vertical, distances } = float;
	const across = sideOf(SIDES_ACROSS, horizontal) ?? null;
	const down = sideOf(SIDES_DOWN, vertical) ?? null;
	const verticalFrom = FROM_DOWN.find((each) => each === vertical.from) ?? "margin";
	return {
		horizontal: across,
		left: across === null ? offsetOf(horizontal) : null,
		horizontalFrom: FROM_ACROSS.find((each) => each === horizontal.from) ?? "column",
		vertical: down === null ? offsetOf(vertical) : null,
		verticalAlign: down,
		verticalFrom,
		fromTop: distances.top,
		fromBottom: distances.bottom,
		fromLeft: distances.left,
		fromRight: distances.right,
		moveWithText: verticalFrom === "paragraph",
		allowOverlap: findChild(table.element, `w:tblPr/${OVERLAP}`)?.attributes["w:val"] !== "never",
	};
}

/** What a place down the page is measured from once some of it changes. A table that no longer goes with its paragraph stays on its page. */
function changedFrom(before: TablePlace, change: PlaceChange): TablePlace["verticalFrom"] {
	const { verticalFrom, moveWithText } = change;
	if (moveWithText === true && verticalFrom === undefined) return "paragraph";
	const from = verticalFrom ?? before.verticalFrom;
	if (moveWithText === true && from !== "paragraph") throw new Error(t("problem.move-with-text"));
	return moveWithText === false && from === "paragraph" ? "page" : from;
}

/** How far across a table is once some of its place changes, a length taking the place of a side. */
function changedAcross(before: TablePlace, { horizontal, left }: PlaceChange) {
	if (left !== undefined && left !== null) return { horizontal: null, left };
	if (horizontal !== undefined) return { horizontal, left: null };
	return { horizontal: before.horizontal, left: before.left };
}

/** How far down a table is once some of its place changes, a side taking the place of a length. */
function changedDown(
	before: TablePlace,
	{ vertical, verticalAlign }: PlaceChange,
	{ from, top }: { readonly from: TablePlace["verticalFrom"]; readonly top: number },
) {
	if (verticalAlign !== undefined && verticalAlign !== null) {
		if (from === "paragraph") throw new Error(t("problem.side-of-paragraph"));
		return { vertical: null, verticalAlign };
	}
	if (vertical !== undefined) return { vertical, verticalAlign: null };
	const wasWithText = before.verticalFrom === "paragraph";
	if (wasWithText && from === "page") return { vertical: top, verticalAlign: null };
	if (from === "paragraph" && !wasWithText) return { vertical: 0, verticalAlign: null };
	return { vertical: before.vertical, verticalAlign: before.verticalAlign };
}

/** Where a table stands once some of its place changes. Throws where the changes do not go together. */
export function changedPlace(target: TableTarget, change: PlaceChange): TablePlace {
	const before = readPlace(target);
	const from = changedFrom(before, change);
	const top = currentLayout().tables.get(target.table)?.top ?? 0;
	return {
		...before,
		...given(change),
		...changedAcross(before, change),
		...changedDown(before, change, { from, top }),
		verticalFrom: from,
		moveWithText: from === "paragraph",
	};
}

/** An axis of a place as a float has it. */
function axisOf(from: string, side: string | null, offset: number | null): AxisPosition {
	return { from, align: side === "centre" ? "center" : (side ?? undefined), offset: offset ?? 0 };
}

function floatOf(place: TablePlace): TableFloat {
	return {
		horizontal: axisOf(place.horizontalFrom, place.horizontal, place.left),
		vertical: axisOf(place.verticalFrom, place.verticalAlign, place.vertical),
		distances: {
			top: place.fromTop,
			bottom: place.fromBottom,
			left: place.fromLeft,
			right: place.fromRight,
		},
	};
}

/** Has text go round a table, at a place. */
export function tablePlaced(target: TableTarget, change: PlaceChange): Change {
	const place = changedPlace(target, change);
	const changed = changeProperties(
		target.table.element,
		(own) => {
			const placed = withTableFloat(own, floatOf(place));
			if (place.allowOverlap) return withoutProperties(placed, OVERLAP);
			return withProperty(placed, element(OVERLAP, { "w:val": "never" }));
		},
		"w:tblPr",
	);
	return keepingSelection(target, changed);
}
