import { element, withElements, type XmlElement } from "./xml.ts";

/** The elements that fill text. */
const FILLS = ["a:noFill", "a:solidFill", "a:gradFill", "a:blipFill", "a:pattFill", "a:grpFill"];

/** What a:rPr may hold, in the order Office Open XML wants it. */
const ORDER = [
	"a:ln",
	...FILLS,
	"a:effectLst",
	"a:effectDag",
	"a:highlight",
	"a:uLnTx",
	"a:uLn",
	"a:uFillTx",
	"a:uFill",
	"a:latin",
	"a:ea",
	"a:cs",
	"a:sym",
	"a:hlinkClick",
	"a:hlinkMouseOver",
	"a:rtl",
	"a:extLst",
];

/** Run properties for text filled with a colour element, such as a:srgbClr, or that has no fill of its own. */
export function withTextColour(properties: XmlElement, colour: XmlElement | null): XmlElement {
	const added = colour === null ? [] : [element("a:solidFill", {}, [colour])];
	return withElements(properties, { order: ORDER, replaced: FILLS, added });
}

/** Run properties for text in a font, or in the theme's font for headings or body text. */
export function withFont(
	properties: XmlElement,
	font: { readonly name: string } | { readonly theme: "mj" | "mn" },
): XmlElement {
	if ("name" in font) {
		const replaced = ["a:latin", "a:cs"];
		const added = replaced.map((script) => element(script, { typeface: font.name }));
		return withElements(properties, { order: ORDER, replaced, added });
	}
	const scripts = { "a:latin": "lt", "a:ea": "ea", "a:cs": "cs" };
	const added = Object.entries(scripts).map(([script, suffix]) =>
		element(script, { typeface: `+${font.theme}-${suffix}` }),
	);
	return withElements(properties, { order: ORDER, replaced: Object.keys(scripts), added });
}
