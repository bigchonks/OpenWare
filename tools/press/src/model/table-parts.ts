import { changeProperties } from "./change-paragraphs.ts";
import { emptyParagraph } from "./edit-cells.ts";
import { cellOver, type Grid, type GridCell, gridOf } from "./grid-cells.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import {
	readStory,
	type TableBlock,
	type TableCell,
	type TableRow,
	withBlocks,
} from "./stories.ts";
import {
	childElements,
	childrenNamed,
	element,
	findChild,
	withChildren,
	type XmlElement,
} from "./xml.ts";

// The elements of a table while its rows, columns and cells change, apart from the document around it.

/** What a row or cell has of its own that one made from it does not take: its place among merged cells and repeated rows, and its history. */
const NOT_COPIED = [
	...["w:vMerge", "w:cellMerge", "w:cellIns", "w:cellDel"],
	...["w:tblHeader", "w:ins", "w:del"],
];

/** All of a table's width, in the fiftieths of a per cent that files count it in. */
const WHOLE = 5000;

/** What takes the place of some cells of a row, by their elements. */
export type CellChanges = ReadonlyMap<XmlElement, readonly XmlElement[]>;

/** Reads a table's element as a table. */
export function readTable(whole: XmlElement): TableBlock {
	const holder = element("w:body", {}, [whole]);
	const plain = { where: null, part: "", tableStyle: undefined, automatic: undefined };
	const [table] = readStory({ ...plain, trail: [holder] }).tables;
	if (table === undefined) throw new Error("It is no table");
	return table;
}

/** A row with others in place of some of its cells: none when it is left without cells. */
export function rowWith({ element: row, cells }: TableRow, changes: CellChanges): XmlElement[] {
	const isLeft = cells.some((cell) => changes.get(cell.element)?.length !== 0);
	return isLeft ? [withBlocks(row, changes)] : [];
}

/** A row with its settings, its w:trPr, changed. */
export function changeRowSettings(
	row: XmlElement,
	change: (own: XmlElement) => XmlElement,
): XmlElement {
	const own = change(findChild(row, "w:trPr") ?? element("w:trPr"));
	const others = childElements(row).filter(({ name }) => name !== "w:trPr");
	const exceptions = others.filter(({ name }) => name === "w:tblPrEx");
	const cells = others.filter(({ name }) => name !== "w:tblPrEx");
	return withChildren(row, [...exceptions, ...(own.children.length === 0 ? [] : [own]), ...cells]);
}

/** A table's element with other rows in place of each of its rows. */
export function changeRows(
	table: TableBlock,
	change: (row: TableRow, index: number) => readonly XmlElement[],
): XmlElement {
	const changes = table.rows.map((row, index) => [row.element, change(row, index)] as const);
	return withBlocks(table.element, new Map(changes));
}

/** An element with those of its children that have a name changed. */
export function changeChildren(
	parent: XmlElement,
	name: string,
	change: (child: XmlElement) => XmlElement,
): XmlElement {
	const children = childElements(parent);
	return withChildren(
		parent,
		children.map((child) => (child.name === name ? change(child) : child)),
	);
}

/** An element's settings, such as a w:tcPr, as another one takes them. */
function copiedSettings(holder: XmlElement, name: string): XmlElement[] {
	return childrenNamed(holder, name).map((own) => withoutProperties(own, ...NOT_COPIED));
}

/** An empty cell formatted like another one, as wide as it. */
export function emptyCellLike({ element: cell, story }: TableCell): XmlElement {
	return element("w:tc", {}, [...copiedSettings(cell, "w:tcPr"), emptyParagraph(story)]);
}

/** What a cell is of one merged down: where it starts, a row that it goes on in, or nothing. */
export type Merge = "restart" | "continue" | undefined;

/** A cell that starts a merged one, goes on the one above it, or does neither. */
export function withMerge(cell: XmlElement, merge: Merge): XmlElement {
	const property = element("w:vMerge", { "w:val": merge });
	return changeProperties(
		cell,
		(own) =>
			merge === undefined ? withoutProperties(own, "w:vMerge") : withProperty(own, property),
		"w:tcPr",
	);
}

/** An empty row formatted like another one, its cells that `goesOn` tells going on the merged cells above them. */
export function emptyRowLike(
	{ element: row }: TableRow,
	cells: readonly GridCell[],
	goesOn: (cell: GridCell) => boolean,
): XmlElement {
	const settings = ["w:tblPrEx", "w:trPr"].flatMap((name) => copiedSettings(row, name));
	const copies = cells.map((each) => {
		const empty = emptyCellLike(each.cell);
		return goesOn(each) ? withMerge(empty, "continue") : empty;
	});
	return element("w:tr", {}, [...settings, ...copies]);
}

/** A cell that spans a number of columns. */
export function withSpan(cell: XmlElement, span: number): XmlElement {
	const property = element("w:gridSpan", { "w:val": span });
	return changeProperties(
		cell,
		(own) => (span === 1 ? withoutProperties(own, "w:gridSpan") : withProperty(own, property)),
		"w:tcPr",
	);
}

/** A row that leaves out a number of columns before its first cell, for one that leaves out some. */
export function withColumnsBefore(row: XmlElement, count: number): XmlElement {
	const before = element("w:gridBefore", { "w:val": count });
	return changeChildren(row, "w:trPr", (own) =>
		changeChildren(withoutProperties(own, "w:wBefore"), "w:gridBefore", () => before),
	);
}

export function sumOf(numbers: readonly number[]): number {
	return numbers.reduce((total, each) => total + each, 0);
}

/** A w:tblW or w:tcW for another width in twips, `share` of the table's: one left to the contents stays so. */
function resized(width: XmlElement, twips: number, share: number): XmlElement {
	const { "w:type": type = "dxa", "w:w": written = "" } = width.attributes;
	if (type === "pct" || written.endsWith("%")) {
		return element(width.name, { "w:w": Math.round(WHOLE * share), "w:type": "pct" });
	}
	const isSet = type === "dxa" && Number.parseFloat(written) > 0;
	return isSet ? element(width.name, { "w:w": twips, "w:type": "dxa" }) : width;
}

/** How the settings of a table and of its cells write their widths. */
export interface WidthWriter {
	/** The w:tblPr of a table `twips` wide. */
	table(own: XmlElement, twips: number): XmlElement;
	/** The w:tcPr of a cell `twips` wide, which are `share` of its table's width. */
	cell(own: XmlElement, twips: number, share: number): XmlElement;
}

/** What keeps the way in which each width is written, and those that are left to the contents. */
export const KEPT_WIDTHS: WidthWriter = {
	table: (own, twips) =>
		changeChildren(own, "w:tblW", (width) =>
			width.attributes["w:type"] === "pct" ? width : resized(width, twips, 1),
		),
	cell: (own, twips, share) =>
		changeChildren(own, "w:tcW", (width) => resized(width, twips, share)),
};

/** A table whose grid has columns of these widths in twips, its cells as wide as the columns they span. */
export function withColumnWidths(
	whole: XmlElement,
	widths: readonly number[],
	writer = KEPT_WIDTHS,
): XmlElement {
	const total = sumOf(widths);
	const table = readTable(whole);
	const grid = gridOf(table);
	const sized = ({ cell, left, right }: GridCell) => {
		const twips = sumOf(widths.slice(left, right + 1));
		return changeProperties(
			cell.element,
			(own) => writer.cell(own, twips, twips / total),
			"w:tcPr",
		);
	};
	const changed = changeRows(table, (row, index) =>
		rowWith(row, new Map(grid[index]?.map((each) => [each.cell.element, [sized(each)]]))),
	);
	const columns = widths.map((width) => element("w:gridCol", { "w:w": width }));
	const sizedTable = changeProperties(changed, (own) => writer.table(own, total), "w:tblPr");
	const own = childrenNamed(sizedTable, "w:tblPr");
	const rest = childElements(changed).filter(
		({ name }) => !["w:tblPr", "w:tblGrid"].includes(name),
	);
	return withChildren(changed, [...own, element("w:tblGrid", {}, columns), ...rest]);
}

/** Whether a cell goes on a merged one that the row above no longer has. */
function hasLostStart(grid: Grid, row: number, { cell, left }: GridCell): boolean {
	const above = cellOver(grid, row - 1, left)?.cell.element;
	return cell.continues && findChild(above, "w:tcPr/w:vMerge") === undefined;
}

/** A table whose cells that went on a merged one it no longer has start anew. */
export function withMergesMended(whole: XmlElement): XmlElement {
	const table = readTable(whole);
	const grid = gridOf(table);
	return changeRows(table, (row, index) => {
		const lost = (grid[index] ?? []).filter((each) => hasLostStart(grid, index, each));
		const started = lost.map(({ cell }) => {
			return [cell.element, [withMerge(cell.element, "restart")]] as const;
		});
		return rowWith(row, new Map(started));
	});
}
