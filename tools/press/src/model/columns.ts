import { withProperty } from "./properties.ts";
import { pointsFromTwips, twipsOf } from "./units.ts";
import {
	booleanAttribute,
	childrenNamed,
	element,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

/** A column of a section, in points from the left margin. */
export interface Column {
	readonly left: number;
	readonly width: number;
	/** The space after it, 0 for the last one. */
	readonly spacing: number;
}

/** The columns of a section and what they have in common. */
export interface ColumnSetup {
	readonly columns: readonly Column[];
	/** Whether every column and every space is as wide as the others. */
	readonly hasEqualColumns: boolean;
	/** Whether a line is drawn down the middle of each space. */
	readonly hasLineBetween: boolean;
}

/** The most columns that a section has. */
export const MOST_TEXT_COLUMNS = 45;

/** The space between columns where nothing else is asked for, in points. */
export const USUAL_SPACING = 35.4;

/** The narrowest that a column of a file is laid out, whatever that says. */
const LEAST_WIDTH = 12;

function pointsAt(holder: XmlElement | undefined, name: string, usual: number): number {
	return pointsFromTwips(numberAttribute(holder, name, usual));
}

/** Columns side by side, each after the space of the one before. */
function sideBySide(columns: readonly Omit<Column, "left">[]): Column[] {
	let left = 0;
	return columns.map(({ width, spacing }, at) => {
		const column = { left, width, spacing: at === columns.length - 1 ? 0 : spacing };
		left += width + spacing;
		return column;
	});
}

/** Reads the columns of a section, a w:sectPr, whose text is `room` wide between the margins. */
export function readColumns(section: XmlElement | undefined, room: number): ColumnSetup {
	const cols = findChild(section, "w:cols");
	const own = childrenNamed(cols, "w:col").slice(0, MOST_TEXT_COLUMNS);
	const hasLineBetween = booleanAttribute(cols, "w:sep") === true;
	if (booleanAttribute(cols, "w:equalWidth") === false && own.length > 0) {
		const columns = own.map((col) => ({
			width: Math.max(LEAST_WIDTH, pointsAt(col, "w:w", 0)),
			spacing: Math.max(0, pointsAt(col, "w:space", 0)),
		}));
		return { columns: sideBySide(columns), hasEqualColumns: false, hasLineBetween };
	}
	const written = Math.trunc(numberAttribute(cols, "w:num", 1));
	const count = Math.min(MOST_TEXT_COLUMNS, Math.max(1, written));
	const spacing = Math.max(0, pointsAt(cols, "w:space", 720));
	const width = Math.max(LEAST_WIDTH, (room - spacing * (count - 1)) / count);
	const columns = sideBySide(Array.from({ length: count }, () => ({ width, spacing })));
	return { columns, hasEqualColumns: true, hasLineBetween };
}

/** The w:col elements of columns of their own widths, the last as wide as the whole twentieths of a point left of the others. */
function writtenColumns(columns: readonly Omit<Column, "left">[]): XmlElement[] {
	const total = twipsOf(columns.reduce((sum, { width, spacing }) => sum + width + spacing, 0));
	const last = columns.length - 1;
	let left = total;
	return columns.map(({ width, spacing }, at) => {
		if (at === last) return element("w:col", { "w:w": left });
		const [own, space] = [twipsOf(width), twipsOf(spacing)];
		left -= own + space;
		return element("w:col", { "w:w": own, "w:space": space });
	});
}

/** A section's setup, a w:sectPr, with its text in other columns, whose places follow from their widths. */
export function withColumns(
	setup: XmlElement,
	{
		columns,
		hasEqualColumns,
		hasLineBetween,
	}: Omit<ColumnSetup, "columns"> & { readonly columns: readonly Omit<Column, "left">[] },
): XmlElement {
	const isSeveral = columns.length > 1;
	const spacing = isSeveral ? (columns[0]?.spacing ?? USUAL_SPACING) : USUAL_SPACING;
	const attributes = {
		"w:num": isSeveral ? columns.length : undefined,
		"w:sep": isSeveral && hasLineBetween ? 1 : undefined,
		"w:space": twipsOf(spacing),
		"w:equalWidth": hasEqualColumns ? undefined : 0,
	};
	const own = hasEqualColumns ? [] : writtenColumns(columns);
	return withProperty(setup, element("w:cols", attributes, own));
}
