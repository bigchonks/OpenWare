import { readMargins, type Sides } from "./cell-sides.ts";
import { cellsChanged, chosenCells } from "./change-cells.ts";
import { changeProperties } from "./change-paragraphs.ts";
import type { TableTarget } from "./edit-table.ts";
import type { Change } from "./edit-text.ts";
import { isOn, propertiesOf, withoutProperties, withProperty } from "./properties.ts";
import { tableProperties } from "./table-frame.ts";
import { marginsElement, type SettingsChange, setsMargins } from "./table-settings.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** What the Cell Options dialog sets, margins in points. */
export interface CellSettings extends Sides<number> {
	/** Whether the margins are those of the whole table. */
	readonly sameAsTable: boolean;
	readonly wrapText: boolean;
	readonly fitText: boolean;
}

/** The options of the first of the chosen cells, `sameAsTable` telling whether to show it with the table's margins, or left out as it is. */
export function cellSettings(target: TableTarget, sameAsTable?: boolean): CellSettings {
	const [cell] = chosenCells(target);
	const own = propertiesOf(findChild(cell?.element, "w:tcPr"));
	const margins = own.get("w:tcMar");
	const shared = tableProperties(target.table, target.document.looks).get("w:tblCellMar");
	const isSame = sameAsTable ?? margins === undefined;
	return {
		...readMargins(isSame ? undefined : margins, shared),
		sameAsTable: isSame,
		wrapText: !isOn(own.get("w:noWrap")),
		fitText: isOn(own.get("w:tcFitText")),
	};
}

/** The settings of a cell, a w:tcPr, with one that is on or off, or as they are where `on` is undefined. */
function withSwitch(own: XmlElement, name: string, on: boolean | undefined): XmlElement {
	if (on === undefined) return own;
	return on ? withProperty(own, element(name)) : withoutProperties(own, name);
}

/** The settings of a cell with the margins that a change gives, those left out being the table's. */
function withMargins(
	own: XmlElement,
	change: SettingsChange<CellSettings>,
	shared: XmlElement | undefined,
): XmlElement {
	const name = "w:tcMar";
	if (setsMargins(change)) return withProperty(own, marginsElement(name, change));
	if (change.sameAsTable === true) return withoutProperties(own, name);
	const isApart = change.sameAsTable === false && findChild(own, name) === undefined;
	if (!isApart) return own;
	return withProperty(own, marginsElement(name, readMargins(undefined, shared)));
}

/** Changes the options of the chosen cells. */
export function cellSettingsChanged(
	target: TableTarget,
	change: SettingsChange<CellSettings>,
): Change {
	const { wrapText, fitText } = change;
	const shared = tableProperties(target.table, target.document.looks).get("w:tblCellMar");
	const noWrap = wrapText === undefined ? undefined : !wrapText;
	const changed = (own: XmlElement) => {
		const wrapped = withSwitch(withMargins(own, change, shared), "w:noWrap", noWrap);
		return withSwitch(wrapped, "w:tcFitText", fitText);
	};
	return cellsChanged(target, () => (cell) => changeProperties(cell, changed, "w:tcPr"));
}
