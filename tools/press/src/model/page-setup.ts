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

/** What w:pgMar calls each length that it holds. */
const WRITTEN_LENGTHS = {
	...{ top: "w:top", right: "w:right", bottom: "w:bottom", left: "w:left" },
	...{ header: "w:header", footer: "w:footer", gutter: "w:gutter" },
} as const;

type MarginLengths = Readonly<Record<keyof typeof WRITTEN_LENGTHS, number>>;

/** The page setup of a section with the lengths of its w:pgMar that differ from those before, or all of them for one without any. */
export function withMarginAttributes(
	setup: XmlElement,
	before: MarginLengths,
	after: MarginLengths,
): XmlElement {
	const own = findChild(setup, "w:pgMar")?.attributes;
	const names = Object.keys(WRITTEN_LENGTHS) as (keyof MarginLengths)[];
	const changed = names.filter((name) => before[name] !== after[name]);
	if (changed.length === 0) return setup;
	const written = (own === undefined ? names : changed).map((name) => [
		WRITTEN_LENGTHS[name],
		twipsOf(after[name]),
	]);
	return withProperty(setup, element("w:pgMar", { ...own, ...Object.fromEntries(written) }));
}

/** The page setup of a section with its headers and footers as far from the page's edges as told. Its margins stay as they are. */
export function withHeaderDistance(
	setup: XmlElement,
	section: Pick<Section, "distance" | "margins">,
	distance: Section["distance"],
): XmlElement {
	const hasMargins = findChild(setup, "w:pgMar") !== undefined;
	const full = hasMargins ? setup : withMargins(setup, section, section.margins);
	const places = {
		"w:header": twipsOf(distance.header),
		"w:footer": twipsOf(distance.footer),
	};
	const kept = findChild(full, "w:pgMar")?.attributes;
	return withProperty(full, element("w:pgMar", { ...kept, ...places }));
}
