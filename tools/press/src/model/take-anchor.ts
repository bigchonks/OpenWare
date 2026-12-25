import type { Drawing } from "./drawing.ts";
import { type FloatOffsets, withOffsets } from "./float-position.ts";
import { drawingRun, drawingUnits } from "./floating-object.ts";
import { framedParts, type GraphicParts, withPrefixes } from "./grouped-graphic.ts";
import { wrapElement } from "./wrap-element.ts";
import { childElements, element, type XmlElement } from "./xml.ts";

/** The attributes by which programs know one anchor from all others. */
const OWN_IDS: ReadonlySet<string> = new Set(["wp14:anchorId", "wp14:editId"]);

/** An object that stands in the place of another one. */
export interface Successor {
	readonly parts: GraphicParts;
	readonly drawing: Pick<
		Drawing,
		"kind" | "geometry" | "adjustments" | "width" | "height" | "keepsRatio"
	>;
	/** How far it stands from what the other one is measured from, where that floats. */
	readonly offsets: FloatOffsets;
	/** Its place among the floating objects, the larger ones in front. */
	readonly order: number;
	/** The prefixes that its parts use. */
	readonly prefixes: Readonly<Record<string, string>>;
}

/** The wp:anchor of `before`, with another object in it. */
function anchorFor(anchor: XmlElement, before: Drawing, next: Successor): XmlElement {
	const { drawing, order } = next;
	const { wrap, wrapping } = before;
	const wrapped = { ...drawing, wrap: { ...wrap, outline: undefined } };
	const kept = Object.entries(anchor.attributes).filter(([name]) => !OWN_IDS.has(name));
	const attributes = { ...Object.fromEntries(kept), relativeHeight: String(order) };
	const children = [
		element("wp:extent", { cx: drawingUnits(drawing.width), cy: drawingUnits(drawing.height) }),
		element("wp:effectExtent", { l: 0, t: 0, r: 0, b: 0 }),
		wrapElement(wrapped, { wrapping, sides: wrap.sides }),
		...framedParts(next.parts, drawing.keepsRatio),
	];
	return withOffsets({ ...anchor, attributes, children }, before, next.offsets);
}

/** The wp:inline of `before`, with another object in it. */
function inlineFor(inline: XmlElement, { parts, drawing }: Successor): XmlElement {
	const { width, height, keepsRatio } = drawing;
	const extent = element("wp:extent", { cx: drawingUnits(width), cy: drawingUnits(height) });
	const kept = Object.entries(inline.attributes).filter(([name]) => !OWN_IDS.has(name));
	const children = [extent, ...framedParts(parts, keepsRatio)];
	return { ...inline, attributes: Object.fromEntries(kept), children };
}

/** A run that has an object stand where `before` does, with the anchor and the wrapping of that. */
export function takeAnchor(before: Drawing, next: Successor): XmlElement[] {
	const [frame] = childElements(before.element);
	if (frame === undefined) return [];
	const taken =
		frame.name === "wp:inline" ? inlineFor(frame, next) : anchorFor(frame, before, next);
	return [drawingRun(withPrefixes(taken, next.prefixes), next.parts.content)];
}
