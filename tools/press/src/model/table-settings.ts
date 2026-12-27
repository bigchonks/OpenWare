import { CELL_SIDES, readMargins, type Sides } from "./cell-sides.ts";
import { changeProperties } from "./change-paragraphs.ts";
import type { TableTarget } from "./edit-table.ts";
import type { Change } from "./edit-text.ts";
import type { Looks } from "./looks.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { cursorLayout, keepingSelection, widthWriter } from "./size-table.ts";
import type { TableBlock } from "./stories.ts";
import { readSpacing, resizesToFit, tableProperties } from "./table-frame.ts";
import { changeChildren, withColumnWidths } from "./table-parts.ts";
import { twipsOf } from "./units.ts";
import { element, type XmlElement } from "./xml.ts";

/** What the Table Options dialog sets, lengths in points. */
export interface TableSettings extends Sides<number> {
	/** Whether there is spacing between the cells, which may be 0 wide. */
	readonly allowSpacing: boolean;
	/** The room between two cells, half of which is at the side of each. */
	readonly spacing: number;
	readonly resizeToFit: boolean;
}

/** Some settings, those left out or undefined staying as they are. */
export type SettingsChange<Settings> = {
	readonly [Name in keyof Settings]?: Settings[Name] | undefined;
};

/** The settings of a change that it does give. */
export function given<Settings>(change: SettingsChange<Settings>): Partial<Settings> {
	const kept = Object.entries(change).filter(([, value]) => value !== undefined);
	return Object.fromEntries(kept) as Partial<Settings>;
}

/** What of a table's settings a row may have of its own. */
const ROW_SETTINGS = ["w:trPr", "w:tblPrEx"];

/** The options of a table. */
export function tableSettings(table: TableBlock, looks: Looks): TableSettings {
	const properties = tableProperties(table, looks);
	const spacing = properties.get("w:tblCellSpacing");
	return {
		...readMargins(undefined, properties.get("w:tblCellMar")),
		allowSpacing: spacing !== undefined,
		spacing: 2 * readSpacing(spacing),
		resizeToFit: resizesToFit(properties),
	};
}

/** Margins as an element, a w:tblCellMar or a w:tcMar, those that are undefined left out. */
export function marginsElement(name: string, margins: SettingsChange<Sides<number>>): XmlElement {
	const sides = CELL_SIDES.flatMap((side) => {
		const points = margins[side];
		if (points === undefined) return [];
		return [element(`w:${side}`, { "w:w": twipsOf(points), "w:type": "dxa" })];
	});
	return element(name, {}, sides);
}

/** Whether a change sets any of the four margins. */
export function setsMargins(change: SettingsChange<Sides<number>>): boolean {
	return CELL_SIDES.some((side) => change[side] !== undefined);
}

/** A table without what its rows have of their own for one of its settings, so that they follow it. */
export function withRowsFollowing(table: XmlElement, setting: string): XmlElement {
	const without = (own: XmlElement) => withoutProperties(own, setting);
	return changeChildren(table, "w:tr", (row) =>
		ROW_SETTINGS.reduce((changed, name) => changeChildren(changed, name, without), row),
	);
}

/** A table with other default margins of its cells. */
function withMargins(table: XmlElement, margins: Sides<number>): XmlElement {
	const written = marginsElement("w:tblCellMar", margins);
	const changed = changeProperties(table, (own) => withProperty(own, written), "w:tblPr");
	return withRowsFollowing(changed, "w:tblCellMar");
}

/** A table with some points between its cells, or none of the spacing where undefined. */
function withSpacing(table: XmlElement, spacing: number | undefined): XmlElement {
	const change = (own: XmlElement) => {
		if (spacing === undefined) return withoutProperties(own, "w:tblCellSpacing");
		const width = { "w:w": twipsOf(spacing / 2), "w:type": "dxa" };
		return withProperty(own, element("w:tblCellSpacing", width));
	};
	const changed = changeProperties(table, change, "w:tblPr");
	return withRowsFollowing(changed, "w:tblCellSpacing");
}

/** A table whose columns may get wider for what they hold, or keep the widths that they have now. */
function withResizing({ table, widths }: TableTarget, resizes: boolean): XmlElement {
	const layout = element("w:tblLayout", { "w:type": resizes ? "autofit" : "fixed" });
	const fitsContents = cursorLayout()?.frame.autofit === "contents";
	const writer = fitsContents ? widthWriter("fixed") : undefined;
	const sized = resizes ? table.element : withColumnWidths(table.element, widths, writer);
	return changeProperties(sized, (own) => withProperty(own, layout), "w:tblPr");
}

/** Changes the options of a table. */
export function tableSettingsChanged(
	target: TableTarget,
	change: SettingsChange<TableSettings>,
): Change {
	const { table, document } = target;
	const before = tableSettings(table, document.looks);
	const { allowSpacing = before.allowSpacing, resizeToFit = before.resizeToFit } = change;
	const { spacing = before.spacing } = change;
	const side = (name: keyof Sides<number>) => change[name] ?? before[name];
	let changed = table.element;
	if (resizeToFit !== before.resizeToFit) changed = withResizing(target, resizeToFit);
	if (setsMargins(change)) {
		const margins = { top: side("top"), bottom: side("bottom") };
		changed = withMargins(changed, { ...margins, left: side("left"), right: side("right") });
	}
	if (change.allowSpacing !== undefined || change.spacing !== undefined) {
		changed = withSpacing(changed, allowSpacing ? spacing : undefined);
	}
	return keepingSelection(target, changed);
}
