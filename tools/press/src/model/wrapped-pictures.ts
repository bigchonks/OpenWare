import type { PressWrapping } from "@openware/tool-sdk/headless";
import type { Change } from "./edit-text.ts";
import { openDocument } from "./open-document.ts";
import { type DeviceOptions, option } from "./options.ts";
import { type WrappedObject, wrapObjects } from "./wrap-objects.ts";

/** How text goes round a picture for each choice of the options. */
const WRAPPINGS: Readonly<Record<DeviceOptions["pastePictures"], PressWrapping>> = {
	"In line with text": "in-line",
	Square: "square",
	Tight: "tight",
	"Behind text": "behind",
	"In front of text": "in-front",
	Through: "through",
	"Top and bottom": "top-and-bottom",
};

/** New pictures, which a change selects in line, with text going round them as the options have it. Those that float stand side by side from the start of their paragraph. */
export function withChosenWrapping(change: Change): Change {
	const wrapping = WRAPPINGS[option("pastePictures")];
	const { pack, selection } = change;
	if (wrapping === "in-line" || selection.kind !== "objects") return change;
	const document = openDocument(pack);
	const placed = document.drawings.filter(({ drawing }) => selection.names.includes(drawing.name));
	const objects: WrappedObject[] = [];
	let across = 0;
	for (const anchored of placed) {
		const { drawing } = anchored;
		const offsets = { across, down: 0 };
		objects.push({ anchored, drawing, wrapping, settings: drawing.wrap, offsets });
		across += drawing.width;
	}
	return { pack: wrapObjects(document, objects), selection };
}
