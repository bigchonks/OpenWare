import { t } from "../text.ts";
import { shadingElement } from "./box-elements.ts";
import { cellsChanged } from "./change-cells.ts";
import { changeProperties, changeWithin } from "./change-paragraphs.ts";
import type { TableTarget } from "./edit-table.ts";
import type { Change } from "./edit-text.ts";
import { formatChanges } from "./format-text.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { keepingSelection } from "./size-table.ts";
import type { TableBlock } from "./stories.ts";
import { lookElement, type TableOption, tableOptions } from "./table-options.ts";
import { changeChildren } from "./table-parts.ts";
import { ensureTableStyle } from "./table-styles.ts";
import { wholePart } from "./text-parts.ts";
import { clearedText } from "./text-properties.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

const STYLE = "w:tblStyle";

/** What of its own a table draws in place of what its style does. */
const DRAWN_BY_TABLE = ["w:tblBorders", "w:shd"];
const DRAWN_BY_CELL = ["w:tcBorders", "w:shd"];

/** A table that shows a part of its style or no longer does. */
export function optionChanged(target: TableTarget, option: TableOption, isOn: boolean): Change {
	const { table } = target;
	const look = lookElement({ ...tableOptions(table.element), [option]: isOn });
	const changed = changeProperties(table.element, (own) => withProperty(own, look), "w:tblPr");
	return keepingSelection(target, changed);
}

/** A table whose cells have no borders, shading and text formatting of their own. */
function withoutFormatting({ document }: TableTarget, table: TableBlock): XmlElement {
	const { styles } = document.looks;
	const cells = table.rows.flatMap((row) => row.cells);
	const parts = cells.flatMap(({ story }) => story.paragraphs.map(wholePart));
	const texts = formatChanges(document, parts, (formatting) => clearedText(styles, formatting));
	const clearCell = (cell: XmlElement) =>
		changeProperties(cell, (own) => withoutProperties(own, ...DRAWN_BY_CELL), "w:tcPr");
	const plain = changeWithin(
		table.element,
		new Map([
			...[...texts].map(([block, change]) => [block.element, change] as const),
			...cells.map((cell) => [cell.element, clearCell] as const),
		]),
	);
	const withPlainRows = changeChildren(plain, "w:tr", (row) =>
		changeChildren(row, "w:tblPrEx", (own) => withoutProperties(own, ...DRAWN_BY_TABLE)),
	);
	return changeProperties(
		withPlainRows,
		(own) => withoutProperties(own, ...DRAWN_BY_TABLE),
		"w:tblPr",
	);
}

/** A table in the style with a name, with or without the formatting of its own. Throws where there is no such style. */
export function tableStyled(target: TableTarget, name: string, clears: boolean): Change {
	const { document, table } = target;
	const style = ensureTableStyle(document, name);
	if (style === undefined) throw new Error(t("problem.no-table-style", { name }));
	const { pack, id } = style;
	const own = clears ? withoutFormatting(target, table) : table.element;
	const styled = changeProperties(
		own,
		(properties) => withProperty(properties, element(STYLE, { "w:val": id })),
		"w:tblPr",
	);
	return keepingSelection({ ...target, document: { ...document, pack } }, styled);
}

/** A table without a style. */
export function tableUnstyled(target: TableTarget): Change {
	const changed = changeProperties(
		target.table.element,
		(own) => withoutProperties(own, STYLE),
		"w:tblPr",
	);
	return keepingSelection(target, changed);
}

/** The selected cells filled with a colour, or with what their table's style gives them for No Colour. Throws for a colour that there is none of. */
export function cellsShaded(target: TableTarget, colour: string): Change {
	const { theme } = target.document.looks;
	const settings = { fill: colour, pattern: "Clear", patternColour: "Automatic" } as const;
	const shading = shadingElement(settings, theme);
	return cellsChanged(
		target,
		() => (cell) =>
			changeProperties(
				cell,
				(own) => (shading === null ? withoutProperties(own, "w:shd") : withProperty(own, shading)),
				"w:tcPr",
			),
	);
}

/** Whether a table has a style. */
export function hasStyle({ element: table }: TableBlock): boolean {
	return findChild(table, `w:tblPr/${STYLE}`) !== undefined;
}
