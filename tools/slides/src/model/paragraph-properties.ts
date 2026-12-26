import { BULLET_PARTS } from "./bullet.ts";
import type { TabStop } from "./tab-stops.ts";
import type { Spacing } from "./text.ts";
import { emuOf } from "./units.ts";
import { element, withAttribute, withElements, type XmlElement } from "./xml.ts";

/** What a:pPr may hold, in the order Office Open XML wants it. */
const ORDER = [
	"a:lnSpc",
	"a:spcBef",
	"a:spcAft",
	"a:buClrTx",
	"a:buClr",
	"a:buSzTx",
	"a:buSzPct",
	"a:buSzPts",
	"a:buFontTx",
	"a:buFont",
	"a:buNone",
	"a:buAutoNum",
	"a:buChar",
	"a:buBlip",
	"a:tabLst",
	"a:defRPr",
	"a:extLst",
];

/** Files hold points in hundredths and shares of a line in thousandths of a percent. */
function spacingValue({ unit, value }: Spacing): XmlElement {
	return unit === "points"
		? element("a:spcPts", { val: Math.round(value * 100) })
		: element("a:spcPct", { val: Math.round(value * 100_000) });
}

/** Paragraph properties with the space between lines, or before or after the paragraph, set. */
export function withSpacing(
	properties: XmlElement,
	name: "a:lnSpc" | "a:spcBef" | "a:spcAft",
	spacing: Spacing,
): XmlElement {
	const added = [element(name, {}, [spacingValue(spacing)])];
	return withElements(properties, { order: ORDER, replaced: [name], added });
}

/** Paragraph properties with an element of their bullet, such as its a:buClr, in place of the one that says the same. */
export function withBulletPart(properties: XmlElement, part: XmlElement): XmlElement {
	const kinds = Object.values(BULLET_PARTS);
	const replaced = kinds.find((names) => names.includes(part.name)) ?? [];
	return withElements(properties, { order: ORDER, replaced, added: [part] });
}

/** Paragraph properties with tab stops of their own in place of any they have. */
export function withTabStops(properties: XmlElement, stops: readonly TabStop[]): XmlElement {
	const tabs = stops.map(({ position, alignment }) =>
		element("a:tab", { pos: emuOf(position), algn: alignment }),
	);
	const added = [element("a:tabLst", {}, tabs)];
	return withElements(properties, { order: ORDER, replaced: ["a:tabLst"], added });
}

/** Paragraph properties with their margin and first-line indent, in points. */
export function withIndents(
	properties: XmlElement,
	{ marginLeft, indent }: { readonly marginLeft: number; readonly indent: number },
): XmlElement {
	const moved = withAttribute(properties, "marL", String(emuOf(marginLeft)));
	return withAttribute(moved, "indent", String(emuOf(indent)));
}

/** Paragraph properties without a margin and first-line indent of their own, so with those of their level. */
export function withoutIndents(properties: XmlElement): XmlElement {
	const { marL: _, indent: __, ...attributes } = properties.attributes;
	return { ...properties, attributes };
}
