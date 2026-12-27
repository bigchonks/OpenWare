import type { TableTarget } from "./edit-table.ts";
import { type GridCell, gridOf } from "./grid-cells.ts";
import { type PreferredWidth, percentOf, readPreferredWidth } from "./preferred-width.ts";
import { isOn } from "./properties.ts";
import { cellsIn, laidOutTable } from "./size-table.ts";
import { readTableFloat } from "./table-float.ts";
import { tableProperties } from "./table-frame.ts";
import { sumOf } from "./table-parts.ts";
import type { SettingsChange } from "./table-settings.ts";
import { pointsFromTwips } from "./units.ts";
import { findChild, numberAttribute, type XmlElement } from "./xml.ts";

export const TABLE_ALIGNMENTS = ["left", "centre", "right"] as const;
export const TABLE_WRAPPINGS = ["none", "around"] as const;
export const HEIGHT_RULES = ["at-least", "exactly"] as const;
export const CELL_ANCHORS = ["top", "centre", "bottom"] as const;

export type TableAlignment = (typeof TABLE_ALIGNMENTS)[number];

/** What the Table Properties dialog sets, lengths in points. */
export interface TableProperties {
	readonly preferredWidth: PreferredWidth;
	readonly alignment: TableAlignment;
	readonly indent: number;
	readonly wrapping: (typeof TABLE_WRAPPINGS)[number];
	/** The height that the selected rows are set to, or none. */
	readonly rowHeight: number | "none";
	readonly heightRule: (typeof HEIGHT_RULES)[number];
	readonly breakAcrossPages: boolean;
	readonly repeatHeader: boolean;
	readonly columnWidth: PreferredWidth;
	readonly cellWidth: PreferredWidth;
	readonly verticalAlign: (typeof CELL_ANCHORS)[number];
	/** The alternative text, its name and what it tells, empty for none. */
	readonly title: string;
	readonly description: string;
}

export type PropertiesChange = SettingsChange<TableProperties>;

/** What a file calls each alignment, and each height of text in a cell. */
export const WRITTEN_ALIGNMENTS = { left: "left", centre: "center", right: "right" } as const;
export const WRITTEN_ANCHORS = { top: "top", centre: "center", bottom: "bottom" } as const;

/** What tells the height of a row, that it stays on one page, and that it repeats on each. */
export const ROW_HEIGHT = "w:trHeight";
export const STAYS_WHOLE = "w:cantSplit";
export const HEADER_ROW = "w:tblHeader";

/** The alignment that a w:val gives, left where it gives none that a table has. */
export function alignmentOf(written: string | undefined): TableAlignment {
	if (written === "end") return "right";
	return TABLE_ALIGNMENTS.find((each) => WRITTEN_ALIGNMENTS[each] === written) ?? "left";
}

/** The width that is told of columns or cells: how wide they are drawn, unless it is a share or left open. */
function toldWidth(cell: XmlElement | undefined, drawn: number): PreferredWidth {
	const own = findChild(cell, "w:tcPr/w:tcW");
	const width = readPreferredWidth(own);
	if (percentOf(width) !== undefined) return width;
	return own !== undefined && width === "none" ? "none" : drawn;
}

/** The first cell of the first of the selected columns, one that no other column is part of where there is any. */
function firstOfColumn({ table, area }: TableTarget): GridCell | undefined {
	const cells = gridOf(table).flat();
	const starting = cells.filter(({ left }) => left === area.left);
	return starting.find(({ right }) => right <= area.right) ?? starting[0];
}

/** How wide a cell is drawn, in points. */
function drawnWidth({ widths }: TableTarget, cell: GridCell | undefined): number {
	if (cell === undefined) return 0;
	return pointsFromTwips(sumOf(widths.slice(cell.left, cell.right + 1)));
}

/** How wide the table, the first of the selected columns and the first of the selected cells are drawn, and what a share of each is a share of, in points. */
export function drawnWidths(target: TableTarget) {
	const table = pointsFromTwips(sumOf(target.widths));
	const [cell] = cellsIn(target.table, target.area);
	return {
		preferredWidth: { drawn: table, around: laidOutTable(target.table)?.frame.room ?? table },
		columnWidth: { drawn: drawnWidth(target, firstOfColumn(target)), around: table },
		cellWidth: { drawn: drawnWidth(target, cell), around: table },
	};
}

function rowState({ table, area }: TableTarget) {
	const own = findChild(table.rows[area.top]?.element, "w:trPr");
	const height = findChild(own, ROW_HEIGHT);
	const points = pointsFromTwips(numberAttribute(height, "w:val", 0));
	const isExact = height?.attributes["w:hRule"] === "exact";
	return {
		rowHeight: points > 0 ? points : ("none" as const),
		heightRule: isExact ? ("exactly" as const) : ("at-least" as const),
		breakAcrossPages: !isOn(findChild(own, STAYS_WHOLE)),
		repeatHeader: isOn(findChild(own, HEADER_ROW)),
	};
}

function cellState(target: TableTarget) {
	const [first] = cellsIn(target.table, target.area);
	const anchor = findChild(first?.cell.element, "w:tcPr/w:vAlign")?.attributes["w:val"];
	return {
		cellWidth: toldWidth(first?.cell.element, drawnWidth(target, first)),
		verticalAlign: CELL_ANCHORS.find((each) => WRITTEN_ANCHORS[each] === anchor) ?? "top",
	};
}

/** The properties of a table, and of the first of the selected rows, columns and cells. */
export function readTableProperties(target: TableTarget): TableProperties {
	const { table, document } = target;
	const own = tableProperties(table, document.looks);
	const column = firstOfColumn(target);
	const float = readTableFloat(table);
	const written = own.get("w:jc")?.attributes["w:val"];
	return {
		preferredWidth: readPreferredWidth(own.get("w:tblW")),
		alignment: alignmentOf(float === undefined ? written : float.horizontal.align),
		indent: pointsFromTwips(numberAttribute(own.get("w:tblInd"), "w:w", 0)),
		wrapping: float === undefined ? "none" : "around",
		...rowState(target),
		columnWidth: toldWidth(column?.cell.element, drawnWidth(target, column)),
		...cellState(target),
		title: own.get("w:tblCaption")?.attributes["w:val"] ?? "",
		description: own.get("w:tblDescription")?.attributes["w:val"] ?? "",
	};
}
