import { changeObjects } from "./change-objects.ts";
import type { Command } from "./command.ts";
import { selectedShapes } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import type { OfficePackage } from "./package.ts";
import type { XmlElement } from "./xml.ts";

/** A command that acts on the selected shapes, and so is disabled while there are none. */
export function onShapes(run: Command["run"]): Command {
	return { run, disabled: () => selectedShapes().length === 0 };
}

/** Changes the elements of the selected shapes, in one change. `from` is the presentation with parts that the change needs added to it. */
export function changeShapes(
	change: (shape: XmlElement, object: DrawnObject) => XmlElement,
	from?: OfficePackage,
): void {
	const items = selectedShapes().map((object) => ({ object }));
	changeObjects(items, (shape, { object }) => change(shape, object), from);
}
