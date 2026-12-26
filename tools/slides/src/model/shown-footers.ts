import { booleanAttribute, element, findChild, withElements, type XmlElement } from "./xml.ts";

/** The placeholders that the Header and Footer dialog shows and hides, by their types, which are the names of p:hf's attributes too. */
const FOOTER_TYPES = ["hdr", "dt", "ftr", "sldNum"] as const;

export type FooterType = (typeof FOOTER_TYPES)[number];

/** What a layout or a notes or handout master may hold, in the order Office Open XML wants it. */
const ORDER = [
	"p:cSld",
	"p:clrMap",
	"p:clrMapOvr",
	"mc:AlternateContent",
	"p:transition",
	"p:timing",
	"p:hf",
	"p:notesStyle",
	"p:extLst",
];

export function isFooterType(type: string): type is FooterType {
	return FOOTER_TYPES.some((each) => each === type);
}

/** The headers and footers that a layout or master gives new slides or pages, as its p:hf says, or undefined for one that nothing was set for. */
export function shownFooters(root: XmlElement | undefined): readonly FooterType[] | undefined {
	const settings = findChild(root, "p:hf");
	if (settings === undefined) return undefined;
	return FOOTER_TYPES.filter((type) => booleanAttribute(settings, type) ?? true);
}

/** A layout or master that gives new slides or pages the headers and footers `shown`, and no others. */
export function withShownFooters(root: XmlElement, shown: ReadonlySet<FooterType>): XmlElement {
	const flags = FOOTER_TYPES.map((type) => [type, shown.has(type) ? 1 : 0]);
	const settings = element("p:hf", Object.fromEntries(flags));
	return withElements(root, { order: ORDER, replaced: ["p:hf"], added: [settings] });
}
