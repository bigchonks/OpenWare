import { pointsFromTwips } from "./units.ts";
import { findChild, numberAttribute, type XmlElement } from "./xml.ts";

export type CellSide = "top" | "bottom" | "left" | "right";

/** A value for each side of a cell or a table. */
export type Sides<Value> = Readonly<Record<CellSide, Value>>;

/** The sides in the order that the schema gives the margins of cells. */
export const CELL_SIDES: readonly CellSide[] = ["top", "left", "bottom", "right"];

/** The names files give the left and right sides since they may also call them start and end. */
const OTHER_NAMES: Sides<string> = { top: "top", bottom: "bottom", left: "start", right: "end" };

/** The margins of the cells of a table that sets none, in points. */
const USUAL_MARGINS: Sides<number> = { top: 0, bottom: 0, left: 5.4, right: 5.4 };

/** What an element such as a w:tcBorders or a w:tcMar holds for a side. */
export function sideOf(holder: XmlElement | undefined, side: CellSide): XmlElement | undefined {
	return findChild(holder, `w:${side}`) ?? findChild(holder, `w:${OTHER_NAMES[side]}`);
}

export function bySide<Value>(value: (side: CellSide) => Value): Sides<Value> {
	return { top: value("top"), bottom: value("bottom"), left: value("left"), right: value("right") };
}

/** The margins of a cell in points: those of its own w:tcMar, else those of its table's w:tblCellMar. */
export function readMargins(
	own: XmlElement | undefined,
	shared: XmlElement | undefined,
): Sides<number> {
	return bySide((side) => {
		const margin = sideOf(own, side) ?? sideOf(shared, side);
		if (margin === undefined) return USUAL_MARGINS[side];
		return pointsFromTwips(numberAttribute(margin, "w:w", 0));
	});
}
