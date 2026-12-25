import type { PressWrapping } from "@openware/tool-sdk/headless";
import type { Point } from "../shared/turned-point.ts";
import type { Drawing } from "./drawing.ts";
import { wrapOutline } from "./wrap-outline.ts";
import { OUTLINE_UNITS, WRAP_SIDES, type WrapSides } from "./wrap-settings.ts";
import { element, type XmlElement } from "./xml.ts";

/** The wp:wrapPolygon that follows an outline, which ends where it starts. */
function wrapPolygon(outline: readonly Point[]): XmlElement {
	const [start] = outline;
	const end = outline.at(-1);
	const isClosed = start?.x === end?.x && start?.y === end?.y;
	const closed = start === undefined || isClosed ? outline : [...outline, start];
	const points = closed.map(({ x, y }, at) => {
		const place = { x: Math.round(x * OUTLINE_UNITS), y: Math.round(y * OUTLINE_UNITS) };
		return element(at === 0 ? "wp:start" : "wp:lineTo", place);
	});
	return element("wp:wrapPolygon", { edited: 0 }, points);
}

/** The element of a wp:anchor that has text go round an object. One behind or in front of the text has none do so. */
export function wrapElement(
	drawing: Parameters<typeof wrapOutline>[0] & Pick<Drawing, "wrap">,
	{ wrapping, sides }: { readonly wrapping: PressWrapping; readonly sides: WrapSides },
): XmlElement {
	const wrapText = WRAP_SIDES[sides];
	const polygon = () => [wrapPolygon(drawing.wrap.outline ?? wrapOutline(drawing))];
	switch (wrapping) {
		case "square":
			return element("wp:wrapSquare", { wrapText });
		case "tight":
			return element("wp:wrapTight", { wrapText }, polygon());
		case "through":
			return element("wp:wrapThrough", { wrapText }, polygon());
		case "top-and-bottom":
			return element("wp:wrapTopAndBottom");
		default:
			return element("wp:wrapNone");
	}
}
