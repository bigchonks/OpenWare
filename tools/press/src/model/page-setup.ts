import type { PressMargins } from "@openware/tool-sdk/headless";
import { withProperty } from "./properties.ts";
import type { Section } from "./sections.ts";
import { twipsOf } from "./units.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** A section's page setup, a w:sectPr, with paper of another size or turned another way. */
export function withPaper(
	setup: XmlElement,
	{ width, height, orientation }: Pick<Section, "width" | "height" | "orientation">,
): XmlElement {
	const size = {
		"w:w": twipsOf(width),
		"w:h": twipsOf(height),
		"w:orient": orientation === "landscape" ? orientation : undefined,
	};
	return withProperty(setup, element("w:pgSz", size));
}

/** The page setup of a section with other margins. Its gutter and the places of its headers and footers stay. */
export function withMargins(
	setup: XmlElement,
	{ distance }: Pick<Section, "distance">,
	margins: PressMargins,
): XmlElement {
	const kept = {
		"w:header": twipsOf(distance.header),
		"w:footer": twipsOf(distance.footer),
		"w:gutter": 0,
		...findChild(setup, "w:pgMar")?.attributes,
	};
	const sides = {
		"w:top": twipsOf(margins.top),
		"w:right": twipsOf(margins.right),
		"w:bottom": twipsOf(margins.bottom),
		"w:left": twipsOf(margins.left),
	};
	return withProperty(setup, element("w:pgMar", { ...kept, ...sides }));
}
