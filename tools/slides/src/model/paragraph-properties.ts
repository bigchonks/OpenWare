import type { Spacing } from "./text.ts";
import { element, withElements, type XmlElement } from "./xml.ts";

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
