import { changeEach } from "./change-objects.ts";
import type { Command } from "./command.ts";
import { editedCell, textObjects } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import type { OfficePackage } from "./package.ts";
import type { XmlElement } from "./xml.ts";

/** A command that needs cells to act on, and so is disabled while the table is selected as an object. */
export function onCells(run: Command["run"]): Command {
	return { run, disabled: () => editedCell() === undefined };
}

/** The selected cells, or the cursor's cell, as objects of their own. There are none while no table is edited. */
export function cellObjects(): readonly DrawnObject[] {
	return editedCell() === undefined ? [] : textObjects();
}

/** Changes the a:tc of each selected cell, or of the cursor's cell, in one change. `from` is the presentation with parts that the change needs added to it. */
export function changeCells(
	change: (cell: XmlElement, object: DrawnObject) => XmlElement,
	from?: OfficePackage,
): void {
	changeEach(cellObjects(), change, from);
}
