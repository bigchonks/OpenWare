import { childElements, element, withChildren, type XmlElement } from "./xml.ts";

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

function placeOf({ name }: XmlElement): number {
	const place = ORDER.indexOf(name);
	return place === -1 ? ORDER.length : place;
}

/** Run properties holding `added` in place of the elements named in `replaced`. */
function withElements(
	properties: XmlElement,
	replaced: readonly string[],
	added: readonly XmlElement[],
): XmlElement {
	const kept = childElements(properties).filter((each) => !replaced.includes(each.name));
	const children = [...kept, ...added].sort((one, other) => placeOf(one) - placeOf(other));
	return withChildren(properties, children);
}

/** Run properties with an attribute, such as b, set to `value`. */
export function withAttribute(properties: XmlElement, name: string, value: string): XmlElement {
	return { ...properties, attributes: { ...properties.attributes, [name]: value } };
}

/** Run properties for text filled with a colour element, such as a:srgbClr, or that has no fill of its own. */
export function withTextColour(properties: XmlElement, colour: XmlElement | null): XmlElement {
	return withElements(
		properties,
		FILLS,
		colour === null ? [] : [element("a:solidFill", {}, [colour])],
	);
}

/** Run properties for text in a font, or in the theme's font for headings or body text. */
export function withFont(
	properties: XmlElement,
	font: { readonly name: string } | { readonly theme: "mj" | "mn" },
): XmlElement {
	if ("name" in font) {
		const named = ["a:latin", "a:cs"].map((script) => element(script, { typeface: font.name }));
		return withElements(properties, ["a:latin", "a:cs"], named);
	}
	const scripts = { "a:latin": "lt", "a:ea": "ea", "a:cs": "cs" };
	const followed = Object.entries(scripts).map(([script, suffix]) =>
		element(script, { typeface: `+${font.theme}-${suffix}` }),
	);
	return withElements(properties, Object.keys(scripts), followed);
}
