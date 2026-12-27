import { withAnchor } from "./align-cells.ts";
import { changeProperties, changeWithin, type ParagraphChange } from "./change-paragraphs.ts";
import type { TableTarget } from "./edit-table.ts";
import type { Change } from "./edit-text.ts";
import {
	type PreferredWidth,
	percentOf,
	preferredWidthElement,
	readPreferredWidth,
	twipsIn,
} from "./preferred-width.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { cellsIn, keepingSelection, layoutOf, widthsWith } from "./size-table.ts";
import type { TableBlock } from "./stories.ts";
import { readTableFloat, withoutFloat, withSide } from "./table-float.ts";
import { tableProperties } from "./table-frame.ts";
import type { GridArea } from "./table-grid.ts";
import {
	changeRowSettings,
	changeRows,
	KEPT_WIDTHS,
	readTable,
	sumOf,
	withColumnWidths,
} from "./table-parts.ts";
import {
	alignmentOf,
	HEADER_ROW,
	type PropertiesChange,
	ROW_HEIGHT,
	STAYS_WHOLE,
	type TableAlignment,
	type TableProperties,
	WRITTEN_ALIGNMENTS,
	WRITTEN_ANCHORS,
} from "./table-properties.ts";
import { withRowsFollowing } from "./table-settings.ts";
import { scaledWidths } from "./table-widths.ts";
import { twipsOf } from "./units.ts";
import { element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** A table while its properties change one after another. */
interface Changing {
	readonly target: TableTarget;
	readonly table: TableBlock;
	/** The widths of its columns in twips. */
	readonly widths: readonly number[];
}

// The table

/** A table with a property that its rows follow. */
function withShared(table: XmlElement, property: XmlElement): XmlElement {
	const changed = changeProperties(table, (own) => withProperty(own, property), "w:tblPr");
	return withRowsFollowing(changed, property.name);
}

/** A table with a preferred width, its columns wider or narrower in proportion. */
function withTableWidth({ target, table, widths }: Changing, width: PreferredWidth): XmlElement {
	const { room } = layoutOf(target).frame;
	const twips = twipsIn(width, twipsOf(room));
	const columns = twips === undefined ? widths : scaledWidths(widths, twips);
	const sized = withColumnWidths(table.element, columns);
	return withShared(sized, preferredWidthElement("w:tblW", width));
}

/** A table at a side or in the middle. One that text goes round stands there in what it is placed in. */
function withAlignment({ table }: Changing, alignment: TableAlignment): XmlElement {
	const written = WRITTEN_ALIGNMENTS[alignment];
	const aligned = withShared(table.element, element("w:jc", { "w:val": written }));
	if (readTableFloat(table) === undefined) return aligned;
	return changeProperties(aligned, (own) => withSide(own, written), "w:tblPr");
}

function withIndent({ table }: Changing, indent: number): XmlElement {
	const property = element("w:tblInd", { "w:w": twipsOf(indent), "w:type": "dxa" });
	return withShared(table.element, property);
}

/** A table that text goes round, where it is aligned now, or one in line with the text. */
function withWrapping(
	{ target, table }: Changing,
	wrapping: TableProperties["wrapping"],
): XmlElement {
	const isAround = readTableFloat(table) !== undefined;
	if (isAround === (wrapping === "around")) return table.element;
	const written = tableProperties(table, target.document.looks).get("w:jc")?.attributes["w:val"];
	const side = WRITTEN_ALIGNMENTS[alignmentOf(written)];
	return changeProperties(
		table.element,
		(own) => (isAround ? withoutFloat(own) : withSide(own, side)),
		"w:tblPr",
	);
}

/** A table with a part of its alternative text. */
function withText({ table }: Changing, name: string, text: string): XmlElement {
	return changeProperties(
		table.element,
		(own) =>
			text === ""
				? withoutProperties(own, name)
				: withProperty(own, element(name, { "w:val": text })),
		"w:tblPr",
	);
}

// Rows

/** A table with the settings of the selected rows changed. */
function withRows(
	{ target: { area }, table }: Changing,
	change: (own: XmlElement) => XmlElement,
): XmlElement {
	return changeRows(table, ({ element: row }, index) => {
		const isSelected = index >= area.top && index <= area.bottom;
		return [isSelected ? changeRowSettings(row, change) : row];
	});
}

function withSwitch(own: XmlElement, name: string, on: boolean): XmlElement {
	return on ? withProperty(own, element(name)) : withoutProperties(own, name);
}

/** The settings of a row with another height or rule. What is left out stays, and a rule needs a height. */
function withHeight(
	own: XmlElement,
	{ rowHeight, heightRule }: Pick<PropertiesChange, "rowHeight" | "heightRule">,
): XmlElement {
	const before = findChild(own, ROW_HEIGHT);
	const twips =
		rowHeight === undefined ? numberAttribute(before, "w:val", 0) : twipsOf(Number(rowHeight) || 0);
	if (twips <= 0) return withoutProperties(own, ROW_HEIGHT);
	const kept = before?.attributes["w:hRule"] === "exact" ? "exactly" : "at-least";
	const isExact = (heightRule ?? kept) === "exactly";
	const rule = isExact ? { "w:hRule": "exact" } : {};
	return withProperty(own, element(ROW_HEIGHT, { "w:val": twips, ...rule }));
}

// Columns and cells

/** Widths once those of an area are set, the others sharing what these leave of `total` where there is any left. */
function keepingTotal(
	after: readonly number[],
	total: number,
	{ left, right }: GridArea,
): readonly number[] {
	const isSet = (at: number) => at >= left && at <= right;
	const rest = total - sumOf(after.filter((_, at) => isSet(at)));
	const others = after.filter((_, at) => !isSet(at));
	if (rest <= 0 || others.length === 0) return after;
	const shared = scaledWidths(others, rest).values();
	return after.map((width, at) => (isSet(at) ? width : (shared.next().value ?? width)));
}

function changeCells(table: TableBlock, area: GridArea, change: ParagraphChange): XmlElement {
	const changes = cellsIn(table, area).map(({ cell }) => [cell.element, change] as const);
	return changeWithin(table.element, new Map(changes));
}

/** A table whose columns under an area are as wide as told, which the cells of `named` ask for. */
function withCellWidth(
	{ target, table, widths }: Changing,
	named: GridArea,
	width: PreferredWidth,
): XmlElement {
	const twips = twipsIn(width, sumOf(widths));
	const set = twips === undefined ? widths : widthsWith(widths, cellsIn(table, named), twips);
	const own = tableProperties(table, target.document.looks).get("w:tblW");
	const isShare = percentOf(readPreferredWidth(own)) !== undefined;
	const columns = isShare ? keepingTotal(set, sumOf(widths), named) : set;
	const sized = readTable(withColumnWidths(table.element, columns, KEPT_WIDTHS));
	const property = preferredWidthElement("w:tcW", width);
	return changeCells(sized, named, (cell) =>
		changeProperties(cell, (settings) => withProperty(settings, property), "w:tcPr"),
	);
}

function withColumnWidth(changing: Changing, width: PreferredWidth): XmlElement {
	const { area } = changing.target;
	const bottom = changing.table.rows.length - 1;
	return withCellWidth(changing, { ...area, top: 0, bottom }, width);
}

// All together

/** What changes one property of a table, which is given its new value. */
type Changer<Value> = (changing: Changing, value: Value) => XmlElement;

/** How each property but the height of rows changes. The wrapping comes before the alignment, which tells where a table stands that text goes round. */
const CHANGERS: { readonly [Name in keyof TableProperties]?: Changer<TableProperties[Name]> } = {
	preferredWidth: withTableWidth,
	wrapping: withWrapping,
	alignment: withAlignment,
	indent: withIndent,
	breakAcrossPages: (changing, breaks) =>
		withRows(changing, (own) => withSwitch(own, STAYS_WHOLE, !breaks)),
	repeatHeader: (changing, repeats) =>
		withRows(changing, (own) => withSwitch(own, HEADER_ROW, repeats)),
	columnWidth: withColumnWidth,
	cellWidth: (changing, width) => withCellWidth(changing, changing.target.area, width),
	verticalAlign: ({ target, table }, anchor) =>
		changeCells(table, target.area, (cell) =>
			changeProperties(cell, (own) => withAnchor(own, WRITTEN_ANCHORS[anchor]), "w:tcPr"),
		),
	title: (changing, text) => withText(changing, "w:tblCaption", text),
	description: (changing, text) => withText(changing, "w:tblDescription", text),
};

/** The widths of a table's columns in twips as its grid has them. */
function gridWidths(table: XmlElement): number[] {
	return (findChild(table, "w:tblGrid")?.children ?? []).flatMap((column) =>
		typeof column === "string" ? [] : [numberAttribute(column, "w:w", 0)],
	);
}

/** Changes the properties of a table, and of the selected rows, columns and cells. */
export function tablePropertiesChanged(target: TableTarget, change: PropertiesChange): Change {
	let changing: Changing = { target, table: target.table, widths: target.widths };
	const goOn = (changed: XmlElement, resizes: boolean) => {
		const widths = resizes ? gridWidths(changed) : changing.widths;
		changing = { target, table: readTable(changed), widths };
	};
	const apply = <Name extends keyof TableProperties>(name: Name) => {
		const value = change[name] as TableProperties[Name] | undefined;
		if (value === undefined) return;
		const changed = CHANGERS[name]?.(changing, value);
		if (changed !== undefined) goOn(changed, name.endsWith("Width"));
	};
	for (const name of Object.keys(CHANGERS)) apply(name as keyof TableProperties);
	if (change.rowHeight !== undefined || change.heightRule !== undefined) {
		goOn(
			withRows(changing, (own) => withHeight(own, change)),
			false,
		);
	}
	return keepingSelection(target, changing.table.element);
}
