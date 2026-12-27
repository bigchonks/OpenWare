import { changeObjects } from "./change-objects.ts";
import type { Command } from "./command.ts";
import { currentSlide } from "./document.ts";
import { selectedPictures } from "./object-selection.ts";
import { type DrawnObject, withLookOf } from "./objects.ts";
import type { XmlElement } from "./xml.ts";

/** Changes the element of each selected picture, as one change to the presentation. */
export function changePictures(change: (picture: DrawnObject) => XmlElement): void {
	const items = selectedPictures().map((object) => ({ object }));
	changeObjects(items, (_, { object }) => change(object));
}

/** A command that acts on the selected pictures, and so is disabled while none is. */
export function onPictures(run: Command["run"]): Command {
	return { run, disabled: () => selectedPictures().length === 0 };
}

/** The first selected picture as it would look with another element, or undefined while none is selected. */
export function previewWith(change: (picture: DrawnObject) => XmlElement): DrawnObject | undefined {
	const [picture] = selectedPictures();
	const colours = currentSlide()?.colours;
	if (picture === undefined || colours === undefined) return undefined;
	return withLookOf(picture, change(picture), colours);
}
